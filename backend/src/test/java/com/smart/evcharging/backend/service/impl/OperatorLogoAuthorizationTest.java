package com.smart.evcharging.backend.service.impl;

import static org.junit.jupiter.api.Assertions.*;

import com.smart.evcharging.backend.common.exception.CustomBusinessException;
import com.smart.evcharging.backend.dto.response.FeedbackImageResponse;
import com.smart.evcharging.backend.entity.OperatorProfile;
import com.smart.evcharging.backend.entity.UserAccount;
import com.smart.evcharging.backend.repository.OperatorProfileRepository;
import com.smart.evcharging.backend.repository.UserAccountRepository;
import java.lang.reflect.Proxy;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.AuthorityUtils;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.multipart.MultipartFile;

class OperatorLogoAuthorizationTest {
    private final UUID owner = UUID.randomUUID();
    private final UUID other = UUID.randomUUID();
    private final HashMap<UUID, OperatorProfile> profiles = new HashMap<>();
    private final ArrayList<String> deleted = new ArrayList<>();
    private int uploads;
    private int profileReads;
    private boolean shared;

    private final UserAccountRepository users = proxy(UserAccountRepository.class, (method, args) -> {
        if (method.equals("findLoginId")) return Optional.of(owner);
        if (method.equals("lockByIdAndRole")) return Optional.of(profiles.get(args[0]).getUser());
        throw new AssertionError(method);
    });
    private final OperatorProfileRepository repository = proxy(OperatorProfileRepository.class, (method, args) -> {
        if (method.equals("existsByLogoUrlAndUserIdNot")) return shared;
        if (method.equals("findById")) {
            profileReads++;
            return Optional.ofNullable(profiles.get(args[0]));
        }
        throw new AssertionError(method);
    });
    private final CloudinaryFeedbackImageService images = new CloudinaryFeedbackImageService("") {
        @Override public FeedbackImageResponse upload(MultipartFile file, String publicId) {
            uploads++;
            return new FeedbackImageResponse("https://example.test/upload.png");
        }
        @Override public void deleteOperatorLogo(String url) { deleted.add(url); }
    };
    private final OperatorLogoService service = new OperatorLogoService(repository, users, images);

    interface Handler { Object call(String method, Object[] args); }

    private static <T> T proxy(Class<T> type, Handler handler) {
        return type.cast(Proxy.newProxyInstance(type.getClassLoader(), new Class<?>[] {type},
                (instance, method, args) -> handler.call(method.getName(), args)));
    }

    private void role(String role) {
        SecurityContextHolder.getContext().setAuthentication(UsernamePasswordAuthenticationToken.authenticated(
                "user@example.test", "", AuthorityUtils.createAuthorityList("ROLE_" + role)));
    }

    private OperatorProfile profile(UUID id) {
        var profile = new OperatorProfile();
        profile.setUser(new UserAccount());
        profile.setUserId(id);
        profile.setLogoUrl("https://example.test/old.png");
        profiles.put(id, profile);
        return profile;
    }

    @AfterEach
    void cleanup() {
        SecurityContextHolder.clearContext();
        if (TransactionSynchronizationManager.isSynchronizationActive()) TransactionSynchronizationManager.clearSynchronization();
    }

    @Test
    void operatorCannotChangeAnotherOperatorsLogo() {
        role("OPERATOR");
        var error = assertThrows(CustomBusinessException.class,
                () -> service.changeUrl(other, "https://example.test/logo.png"));
        assertEquals(HttpStatus.FORBIDDEN, error.getStatus());
        assertEquals(0, profileReads);
        assertEquals(0, uploads);
    }

    @Test
    void ownerCanSetUrlAndAdminCanUploadOrRemove() {
        role("OPERATOR");
        var own = profile(owner);
        TransactionSynchronizationManager.initSynchronization();
        service.changeUrl(owner, "https://example.test/new.png");
        assertEquals("https://example.test/new.png", own.getLogoUrl());
        TransactionSynchronizationManager.clearSynchronization();

        role("ADMIN");
        var target = profile(other);
        TransactionSynchronizationManager.initSynchronization();
        service.change(other, new MockMultipartFile("file", "logo.png", "image/png", new byte[] {1}));
        assertEquals("https://example.test/upload.png", target.getLogoUrl());
        assertEquals(1, uploads);
        TransactionSynchronizationManager.getSynchronizations().forEach(s -> s.afterCompletion(TransactionSynchronization.STATUS_COMMITTED));
        assertEquals("https://example.test/old.png", deleted.getFirst());
        TransactionSynchronizationManager.clearSynchronization();
        TransactionSynchronizationManager.initSynchronization();
        service.change(other, null);
        assertNull(target.getLogoUrl());
    }

    @Test
    void rejectsNonHttpAndCredentialBearingUrls() {
        role("ADMIN");
        for (String url : new String[] {"javascript:alert(1)", "https://user:pass@example.test/a", "not a url"}) {
            assertEquals(HttpStatus.BAD_REQUEST, assertThrows(CustomBusinessException.class,
                    () -> service.changeUrl(owner, url)).getStatus());
        }
        assertEquals(0, profileReads);
    }

    @Test
    void replacingSharedUrlDoesNotDeleteItsImageOrTheNewUpload() {
        role("ADMIN");
        profile(other);
        shared = true;
        TransactionSynchronizationManager.initSynchronization();
        service.change(other, new MockMultipartFile("file", new byte[] {1}));
        TransactionSynchronizationManager.getSynchronizations().forEach(s -> s.afterCompletion(TransactionSynchronization.STATUS_COMMITTED));
        assertTrue(deleted.isEmpty());
    }
}
