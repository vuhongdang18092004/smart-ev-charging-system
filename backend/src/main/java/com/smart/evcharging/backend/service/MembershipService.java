package com.smart.evcharging.backend.service;

import com.smart.evcharging.backend.common.exception.SuggestionQuotaException;
import com.smart.evcharging.backend.dto.response.MembershipResponse;
import com.smart.evcharging.backend.repository.DriverMembershipRepository;
import com.smart.evcharging.backend.repository.DriverMembershipRepository.Membership;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;
import java.util.function.Supplier;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

@Slf4j
@Service
@RequiredArgsConstructor
public class MembershipService {
    public static final int QUOTA = 30;
    public static final int DAYS = 30;
    private static final Duration PERIOD = Duration.ofDays(DAYS);
    private final DriverMembershipRepository repository;
    private final TransactionTemplate transactions;

    public void initialize(UUID id, Instant registered) {
        repository.initialize(id, registered.plus(PERIOD));
        log.debug("Driver membership initialized userId={}", id);
    }

    public MembershipResponse current(String email) {
        return transactions.execute(tx -> view(refresh(email)));
    }

    public Membership refresh(String email) {
        return refresh(repository.lock(email));
    }

    public Membership refresh(UUID id) {
        return refresh(repository.lock(id));
    }

    private Membership refresh(Membership old) {
        var updated = refreshAt(old, Instant.now());
        if (!updated.equals(old)) {
            repository.save(updated);
            if (!updated.nextReset().equals(old.nextReset())) log.debug("FREE quota reset userId={}", old.userId());
            if (updated.vipExpires() == null && old.vipExpires() != null) log.debug("VIP expired userId={}", old.userId());
        }
        return updated;
    }

    static Membership refreshAt(Membership old, Instant now) {
        var reset = old.nextReset();
        int free = old.free();
        if (!now.isBefore(reset)) {
            long periods = Duration.between(reset, now).dividedBy(PERIOD) + 1;
            reset = reset.plus(PERIOD.multipliedBy(periods));
            free = QUOTA;
        }
        var expiry = old.vipExpires();
        if (expiry != null && !now.isBefore(expiry)) expiry = null;
        return new Membership(old.userId(), free, expiry == null ? 0 : old.vip(), reset, expiry);
    }

    public void activate(Membership value, Instant now) {
        repository.save(new Membership(value.userId(), value.free(), QUOTA, value.nextReset(), now.plus(PERIOD)));
    }

    public <T> T withSuggestionQuota(String email, Supplier<T> calculate) {
        var held = transactions.execute(tx -> {
            var membership = refresh(email);
            if (membership.free() == 0 && membership.vip() == 0) return null;
            boolean free = membership.free() > 0;
            repository.save(new Membership(membership.userId(), membership.free() - (free ? 1 : 0),
                    membership.vip() - (free ? 0 : 1), membership.nextReset(), membership.vipExpires()));
            return new Reservation(membership.userId(), free, free ? membership.nextReset() : membership.vipExpires());
        });
        if (held == null) throw new SuggestionQuotaException(current(email));
        log.debug("Suggestion quota reserved userId={} free={}", held.userId(), held.free());
        try {
            T result = calculate.get();
            log.debug("Suggestion quota consumed userId={} free={}", held.userId(), held.free());
            return result;
        } catch (RuntimeException failure) {
            try {
                transactions.executeWithoutResult(tx -> refund(held));
            } catch (RuntimeException refundFailure) {
                failure.addSuppressed(refundFailure);
                log.error("Suggestion quota refund failed userId={}", held.userId());
            }
            throw failure;
        }
    }

    private void refund(Reservation held) {
        var current = refresh(held.userId());
        if (held.free() && held.periodEnd().equals(current.nextReset())) {
            repository.save(new Membership(current.userId(), Math.min(QUOTA, current.free() + 1),
                    current.vip(), current.nextReset(), current.vipExpires()));
        } else if (!held.free() && held.periodEnd().equals(current.vipExpires())) {
            repository.save(new Membership(current.userId(), current.free(), Math.min(QUOTA, current.vip() + 1),
                    current.nextReset(), current.vipExpires()));
        } else {
            return;
        }
        log.debug("Suggestion quota refunded userId={} free={}", held.userId(), held.free());
    }

    private static MembershipResponse view(Membership value) {
        boolean vip = value.vipExpires() != null;
        return new MembershipResponse(vip ? "VIP" : "FREE", QUOTA, value.free(), QUOTA, value.vip(),
                value.free() + value.vip(), value.nextReset(), value.vipExpires(), !vip);
    }

    private record Reservation(UUID userId, boolean free, Instant periodEnd) {}
}
