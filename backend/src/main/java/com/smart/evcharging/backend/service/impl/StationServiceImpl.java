package com.smart.evcharging.backend.service.impl;

import com.smart.evcharging.backend.common.base.BaseServiceImpl;
import com.smart.evcharging.backend.common.constants.DomainValues;
import com.smart.evcharging.backend.common.constants.ErrorCodes;
import com.smart.evcharging.backend.common.exception.CustomBusinessException;
import com.smart.evcharging.backend.dto.request.*;
import com.smart.evcharging.backend.dto.response.*;
import com.smart.evcharging.backend.entity.*;
import com.smart.evcharging.backend.repository.*;
import java.math.BigDecimal;
import com.smart.evcharging.backend.service.StationService;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.data.domain.*;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(readOnly = true)
public class StationServiceImpl extends BaseServiceImpl<Station, UUID> implements StationService {
    private static final Comparator<StationImage> IMAGE_ORDER = Comparator.comparingInt(StationImage::getSortOrder)
            .thenComparing(StationImage::getId);
    private final StationRepository stations;
    private final ConnectorRepository connectors;
    private final ConnectorTypeRepository connectorTypes;
    private final UserAccountRepository users;
    private final OperatorProfileRepository profiles;

    public StationServiceImpl(StationRepository stations, ConnectorRepository connectors,
            ConnectorTypeRepository connectorTypes, UserAccountRepository users,
            OperatorProfileRepository profiles) {
        super(stations);
        this.stations = stations;
        this.connectors = connectors;
        this.connectorTypes = connectorTypes;
        this.users = users;
        this.profiles = profiles;
    }

    @Override
    public PaginatedResponse<StationResponse> search(StationFilter filter, Pageable pageable) {
        var authentication = SecurityContextHolder.getContext().getAuthentication();
        boolean driver = authentication != null && authentication.getAuthorities().stream()
                .anyMatch(role -> role.getAuthority().equals("ROLE_DRIVER"));
        return search(filter, pageable, filter.advanced() || driver);
    }

    @Override
    public PaginatedResponse<StationResponse> search(StationFilter filter, Pageable pageable, boolean activeOperatorsOnly) {
        int coordinates = (filter.latitude() == null ? 0 : 1) + (filter.longitude() == null ? 0 : 1)
                + (filter.radiusKm() == null ? 0 : 1);
        if ((coordinates != 0 && coordinates != 3) || invalidBounds(filter)
                || invalidRange(filter.minPowerKw(), filter.maxPowerKw(), false)
                || invalidRange(filter.minPricePerKwh(), filter.maxPricePerKwh(),
                        Boolean.TRUE.equals(filter.minPriceExclusive()) || Boolean.TRUE.equals(filter.maxPriceExclusive()))) {
            throw invalidReference(ErrorCodes.INVALID_REQUEST);
        }
        Specification<Station> matches = active();
        if (activeOperatorsOnly) matches = matches.and(StationSearchFilters.verified(filter));
        if (filter.keyword() != null && !filter.keyword().isBlank()) {
            String keyword = filter.keyword().strip().toLowerCase(Locale.ROOT)
                    .replace("!", "!!").replace("%", "!%").replace("_", "!_");
            String pattern = "%" + keyword + "%";
            matches = matches.and((root, query, cb) -> cb.or(
                    cb.like(cb.lower(root.get("name")), pattern, '!'),
                    cb.like(cb.lower(root.get("address")), pattern, '!')));
        }
        UUID ownerId = currentOperatorId();
        UUID operatorId = ownerId == null ? filter.operatorId() : ownerId;
        if (operatorId != null) {
            matches = matches.and((root, query, cb) -> cb.equal(root.get("operator").get("id"), operatorId));
        }
        if (filter.status() != null) {
            matches = matches.and((root, query, cb) -> cb.equal(root.get("status"), filter.status()));
        }
        if (filter.locationType() != null) {
            matches = matches.and((root, query, cb) -> cb.equal(root.get("locationType"), filter.locationType()));
        }
        if (filter.parkingFeeType() != null) {
            matches = matches.and((root, query, cb) -> cb.equal(root.get("parkingFeeType"), filter.parkingFeeType()));
        }
        Pageable stablePage = PageRequest.of(pageable.getPageNumber(), pageable.getPageSize(), Sort.by("name", "id"));
        var result = stations.findAll(matches, stablePage);
        var powers = maximumPowers(result.getContent());
        var logos = operatorLogos(result.getContent());
        return PaginatedResponse.from(result.map(station -> toStation(station, powers.get(station.getId()), logos.get(station.getOperator().getId()))));
    }

    private Map<UUID, BigDecimal> maximumPowers(List<Station> stations) {
        if (stations.isEmpty()) return Map.of();
        return connectors.findMaximumPowers(stations.stream().map(Station::getId).toList()).stream()
                .collect(Collectors.toMap(ConnectorRepository.StationPower::getStationId,
                        ConnectorRepository.StationPower::getMaxPowerKw));
    }

    private static boolean invalidBounds(StationFilter filter) {
        if (filter.south() == null && filter.north() == null && filter.west() == null && filter.east() == null) return false;
        if (filter.south() == null || filter.north() == null || filter.west() == null || filter.east() == null) return true;
        double longitudeSpan = filter.east() - filter.west();
        if (longitudeSpan < 0) longitudeSpan += 360;
        double latitudeSpan = filter.north() - filter.south();
        return !(longitudeSpan > 0 && longitudeSpan <= 2 && latitudeSpan > 0 && latitudeSpan <= 2);
    }

    private static boolean invalidRange(java.math.BigDecimal min, java.math.BigDecimal max, boolean exclusive) {
        return min != null && max != null && (min.compareTo(max) > 0 || exclusive && min.compareTo(max) == 0);
    }

    @Override
    public StationDetailResponse detail(UUID id) {
        Station station = findById(id);
        requireOwner(station);
        List<ConnectorResponse> items = connectors.findByStationIdOrderById(id).stream()
                .map(StationServiceImpl::toConnector).sorted(java.util.Comparator.comparingInt(c -> portNumber(c.code()))).toList();
        return new StationDetailResponse(stationWithLogo(station, maximumPowers(List.of(station)).get(id)), items);
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public StationDetailResponse create(CreateStationRequest request) {
        Station station = new Station();
        applyStation(station, request.station());
        if (request.images() != null && request.station().images() != null) {
            throw invalidReference(ErrorCodes.AMBIGUOUS_STATION_IMAGES);
        }
        replaceImages(station, request.images() == null ? request.station().images() : request.images());
        stations.save(station);
        Set<String> reservedCodes = new HashSet<>();
        List<ConnectorResponse> items = request.connectors() == null ? List.of() : request.connectors().stream()
                .flatMap(group -> createConnectors(station, group, reservedCodes).stream()).toList();
        stations.flush();
        return new StationDetailResponse(stationWithLogo(station, null), items);
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public StationResponse update(UUID id, StationRequest request) {
        Station station = lockStation(id);
        applyStation(station, request);
        replaceImages(station, request.images());
        stations.flush();
        return stationWithLogo(station, null);
    }

    @Override
    @Transactional
    public void deleteById(UUID id) {
        lockStation(id).markDeleted(Instant.now());
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public StationImageResponse addImage(UUID stationId, StationImageRequest request) {
        Station station = lockStation(stationId);
        boolean primary = Boolean.TRUE.equals(request.isPrimary()) || station.getImages().isEmpty();
        if (primary) {
            station.getImages().forEach(image -> image.setPrimary(false));
        }
        StationImage image = newImage(request, primary);
        station.addImage(image);
        stations.flush();
        return toImage(image);
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public void deleteImage(UUID stationId, UUID imageId) {
        Station station = lockStation(stationId);
        StationImage deleted = station.getImages().stream().filter(image -> imageId.equals(image.getId()))
                .findFirst().orElseThrow(StationServiceImpl::notFound);
        station.getImages().remove(deleted);
        if (deleted.isPrimary()) {
            station.getImages().stream().min(IMAGE_ORDER).ifPresent(image -> image.setPrimary(true));
        }
    }

    private static void replaceImages(Station station, List<StationImageRequest> requested) {
        if (requested == null) {
            return;
        }
        station.getImages().clear();
        int primaryIndex = 0;
        for (int index = 0; index < requested.size(); index++) {
            if (Boolean.TRUE.equals(requested.get(index).isPrimary())) {
                primaryIndex = index;
                break;
            }
        }
        for (int index = 0; index < requested.size(); index++) {
            station.addImage(newImage(requested.get(index), index == primaryIndex));
        }
    }

    private static StationImage newImage(StationImageRequest request, boolean primary) {
        StationImage image = new StationImage();
        image.setUrl(request.url());
        image.setCaption(request.caption());
        image.setPrimary(primary);
        image.setSortOrder(Objects.requireNonNullElse(request.sortOrder(), 0));
        return image;
    }

    private static StationImageResponse toImage(StationImage image) {
        return new StationImageResponse(image.getId(), image.getUrl(), image.getCaption(), image.isPrimary(),
                image.getSortOrder());
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public List<ConnectorResponse> addConnectors(UUID stationId, CreateConnectorsRequest request) {
        Station station = lockStation(stationId);
        return createConnectors(station, request, new HashSet<>(connectors.findCodesByStationId(stationId)));
    }

    @Override
    @Transactional
    public ConnectorResponse updateConnector(UUID id, ConnectorRequest request) {
        Connector connector = lockConnectorStation(id);
        if (request.code() != null && !request.code().isBlank()) {
            String code = request.code().strip();
            if (connectors.existsByStationIdAndCodeAndIdNot(connector.getStation().getId(), code, id)) {
                throw duplicateConnectorCode();
            }
            connector.setCode(code);
        }
        connector.setConnectorType(findConnectorType(request.connectorTypeId()));
        connector.setPowerKw(request.powerKw());
        if (request.status() != null) {
            connector.setStatus(request.status());
        }
        return toConnector(connector);
    }

    @Override
    @Transactional
    public void deleteConnector(UUID id) {
        connectors.delete(lockConnectorStation(id));
    }

    private Station lockStation(UUID id) {
        Station station = stations.findByIdAndDeletedAtIsNull(id).orElseThrow(StationServiceImpl::notFound);
        requireOwner(station);
        return station;
    }

    private UUID currentOperatorId() {
        var authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication == null || authentication.getAuthorities().stream()
                .noneMatch(authority -> authority.getAuthority().equals("ROLE_OPERATOR"))) {
            return null;
        }
        UUID id = users.findLoginId(authentication.getName()).orElseThrow(StationServiceImpl::notFound);
        if (!profiles.existsById(id)) throw notFound();
        return id;
    }

    private void requireOwner(Station station) {
        UUID operatorId = currentOperatorId();
        if (operatorId != null && !operatorId.equals(station.getOperator().getId())) {
            throw notFound();
        }
    }

    private Connector lockConnectorStation(UUID id) {
        lockStation(connectors.findStationId(id).orElseThrow(StationServiceImpl::notFound));
        return connectors.findById(id).orElseThrow(StationServiceImpl::notFound);
    }

    private void applyStation(Station station, StationRequest request) {
        UUID operatorId = currentOperatorId();
        if (operatorId != null && request.operatorId() != null && !operatorId.equals(request.operatorId())) {
            throw new AccessDeniedException(ErrorCodes.OPERATOR_NOT_FOUND);
        }
        UUID ownerId = operatorId == null ? request.operatorId() : operatorId;
        if (ownerId == null) throw invalidReference(ErrorCodes.INVALID_OPERATOR);
        station.setOperator(users.findByIdAndRoleAndDeletedAtIsNull(ownerId, DomainValues.OPERATOR)
                .orElseThrow(() -> invalidReference(ErrorCodes.INVALID_OPERATOR)));
        station.setName(request.name().strip());
        station.setAddress(request.address().strip());
        station.setLat(request.lat());
        station.setLng(request.lng());
        station.setStatus(Objects.requireNonNullElse(request.status(), DomainValues.DEFAULT_STATION_STATUS));
        station.setIs24_7(Objects.requireNonNullElse(request.is24_7(), false));
        station.setOpeningTime(request.openingTime());
        station.setClosingTime(request.closingTime());
        station.setAccessType(Objects.requireNonNullElse(request.accessType(), DomainValues.DEFAULT_STATION_ACCESS));
        station.setSourceUrl(request.sourceUrl());
        if (request.pricePerKwh() != null) {
            station.setPricePerKwh(request.pricePerKwh());
        }
        if (request.phone() != null) {
            station.setPhone(request.phone().isBlank() ? null : request.phone().strip());
        }
        if (request.locationType() != null) {
            station.setLocationType(request.locationType());
        }
        if (request.parkingFeeType() != null) {
            station.setParkingFeeType(request.parkingFeeType());
        }
    }

    private List<ConnectorResponse> createConnectors(Station station, CreateConnectorsRequest request,
            Set<String> reservedCodes) {
        int quantity = Objects.requireNonNullElse(request.quantity(), 1);
        String exactCode = Objects.requireNonNullElse(request.code(), "").strip();
        String prefix = Objects.requireNonNullElse(request.codePrefix(), "").strip();
        if (!exactCode.isEmpty() && (quantity != 1 || !prefix.isEmpty())) {
            throw invalidReference(ErrorCodes.INVALID_CONNECTOR_CODE_GROUP);
        }
        if (!exactCode.isEmpty() && !reservedCodes.add(exactCode)) {
            throw duplicateConnectorCode();
        }

        ConnectorType type = findConnectorType(request.connectorTypeId());
        String baseCode = prefix.isEmpty() ? "#" : prefix + "-";
        List<Connector> ports = new ArrayList<>(quantity);
        int nextNumber = 1;
        for (int index = 0; index < quantity; index++) {
            String code = exactCode;
            if (code.isEmpty()) {
                do {
                    code = baseCode + nextNumber++;
                } while (!reservedCodes.add(code));
            }
            Connector connector = new Connector();
            connector.setStation(station);
            connector.setConnectorType(type);
            connector.setPowerKw(request.powerKw());
            connector.setCode(code);
            connector.setStatus(Objects.requireNonNullElse(request.status(), DomainValues.DEFAULT_CONNECTOR_STATUS));
            ports.add(connector);
        }
        return connectors.saveAll(ports).stream().map(StationServiceImpl::toConnector).sorted(java.util.Comparator.comparingInt(c -> portNumber(c.code()))).toList();
    }

    private ConnectorType findConnectorType(UUID id) {
        return connectorTypes.findById(id)
                .orElseThrow(() -> invalidReference(ErrorCodes.INVALID_CONNECTOR_TYPE));
    }

    private static CustomBusinessException duplicateConnectorCode() {
        return new CustomBusinessException(ErrorCodes.DUPLICATE_STATION_CONNECTOR_CODE, HttpStatus.CONFLICT);
    }

    private Map<UUID, String> operatorLogos(List<Station> stations) {
        var ids = stations.stream().map(s -> s.getOperator().getId()).distinct().toList();
        var logos = new java.util.HashMap<UUID, String>();
        if (!ids.isEmpty()) profiles.findAllById(ids).forEach(p -> logos.put(p.getUserId(), p.getLogoUrl()));
        return logos;
    }

    private static StationResponse toStation(Station station) {
        return toStation(station, null);
    }

    private StationResponse stationWithLogo(Station station, BigDecimal maxPowerKw) {
        return toStation(station, maxPowerKw, operatorLogos(List.of(station)).get(station.getOperator().getId()));
    }

    private static StationResponse toStation(Station station, BigDecimal maxPowerKw) {
        return toStation(station, maxPowerKw, null);
    }

    private static StationResponse toStation(Station station, BigDecimal maxPowerKw, String logo) {
        return new StationResponse(station.getId(), station.getOperator().getId(),
                station.getName(), station.getAddress(), station.getLat(), station.getLng(), station.getStatus(),
                station.getIs24_7(), station.getOpeningTime(), station.getClosingTime(), station.getAccessType(),
                station.getSourceUrl(), station.getLastSyncedAt(), station.getCreatedAt(), station.getUpdatedAt(),
                station.getLocationType(), station.getParkingFeeType(), station.getAvgRating(), station.getRatingCount(),
                station.getImages().stream().sorted(IMAGE_ORDER).map(StationServiceImpl::toImage).toList(),
                station.getPricePerKwh(), station.getPhone(), maxPowerKw, logo);
    }

    static int portNumber(String code) {
        if (code == null) return Integer.MAX_VALUE;
        var match = java.util.regex.Pattern.compile("(?:^#|[-#])([0-9]+)$").matcher(code);
        if (!match.find()) return Integer.MAX_VALUE;
        try { return Integer.parseInt(match.group(1)); } catch (NumberFormatException ex) { return Integer.MAX_VALUE; }
    }

    private static ConnectorResponse toConnector(Connector connector) {
        return new ConnectorResponse(connector.getId(), connector.getStation().getId(),
                connector.getConnectorType().getId(), connector.getPowerKw(),
                connector.getCode(), connector.getStatus(), connector.getConnectorType() == null ? null : connector.getConnectorType().getName());
    }

    private static CustomBusinessException notFound() {
        return new CustomBusinessException(ErrorCodes.NOT_FOUND, HttpStatus.NOT_FOUND);
    }

    private static CustomBusinessException invalidReference(String code) {
        return new CustomBusinessException(code, HttpStatus.BAD_REQUEST);
    }
}
