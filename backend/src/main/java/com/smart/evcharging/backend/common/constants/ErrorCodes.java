package com.smart.evcharging.backend.common.constants;

public final class ErrorCodes {
    public static final String SUGGESTION_QUOTA_EXHAUSTED = "error.suggestion-quota-exhausted";
    public static final String VIP_ACTIVE = "error.membership-vip-already-active";
    public static final String PAYMENT_STATE = "error.payment-invalid-status";
    public static final String PAYMENT_NOT_CONFIGURED = "error.payment-not-configured";
    public static final String PAYMENT_UNAVAILABLE = "error.payment-provider-unavailable";
    public static final String PAYMENT_WEBHOOK_INVALID = "error.payment-webhook-invalid";

    public static final String INVALID_SEARCH_RADIUS = "error.invalid-search-radius";
    public static final String TRIP_PREVIEW_NOT_FOUND = "error.trip-preview-not-found";
    public static final String TRIP_PLAN_INVALID = "error.trip-plan-invalid";
    public static final String FEEDBACK_FORBIDDEN = "error.feedback-forbidden";
    public static final String FEEDBACK_IMAGE_INVALID = "error.feedback-image-invalid";
    public static final String FEEDBACK_IMAGE_TOO_LARGE = "error.feedback-image-too-large";
    public static final String FEEDBACK_UPLOAD_FAILED = "error.feedback-upload-failed";
    public static final String CATALOG_OWNER_REQUIRED = "error.catalog-owner-required";
    public static final String BLOG_FORBIDDEN = "error.blog-forbidden";
    public static final String BLOG_INVALID_STATUS = "error.blog-invalid-status";
    public static final String INVALID_VEHICLE_CONNECTORS = "error.invalid-vehicle-connectors";
    public static final String SUGGESTION_TRIP_INVALID = "error.suggestion-trip-invalid";
    public static final String SUGGESTION_VEHICLE_INVALID = "error.suggestion-vehicle-invalid";
    public static final String SUGGESTION_COMPATIBILITY_UNKNOWN = "error.suggestion-compatibility-unknown";
    public static final String TRIP_MAP_QUOTA = "error.trip-map-quota";
    public static final String SUGGESTION_MAP_UNAVAILABLE = "error.suggestion-map-unavailable";
    public static final String SUGGESTION_MAP_AUTH = "error.suggestion-map-auth";
    public static final String ROUTE_START_UNREACHABLE = "error.route-start-unreachable";
    public static final String ROUTE_END_UNREACHABLE = "error.route-end-unreachable";
    public static final String ROUTE_PROVIDER_UNKNOWN = "error.route-provider-unknown";
    public static final String SUGGESTION_MAP_INVALID = "error.suggestion-map-invalid";
    public static final String SUGGESTION_MAP_TIMEOUT = "error.suggestion-map-timeout";
    public static final String SUGGESTION_UNREACHABLE = "error.suggestion-unreachable";
    public static final String CONFLICT = "error.conflict";
    public static final String DRIVER_REQUIRED = "error.driver-required";
    public static final String INVALID_VEHICLE_INFO = "error.invalid-vehicle-info";
    public static final String DUPLICATE_STATION_CONNECTOR_CODE = "error.duplicate-station-connector-code";
    public static final String INVALID_CONNECTOR_CODE_GROUP = "error.invalid-connector-code-group";
    public static final String INVALID_DRIVER = "error.invalid-driver";
    public static final String INVALID_MEDIA_URL = "error.invalid-media-url";
    public static final String DUPLICATE_REVIEW = "error.duplicate-review";
    public static final String AMBIGUOUS_STATION_IMAGES = "error.ambiguous-station-images";
    public static final String DUPLICATE_BRAND_NAME = "error.duplicate-brand-name";
    public static final String DUPLICATE_CONNECTOR_CODE = "error.duplicate-connector-code";
    public static final String DUPLICATE_USER_EMAIL = "error.duplicate-user-email";
    public static final String OPERATOR_NOT_FOUND = "error.operator-not-found";
    public static final String INVALID_OPERATOR = "error.invalid-operator";
    public static final String INVALID_BRAND = "error.invalid-brand";
    public static final String INVALID_CONNECTOR_TYPE = "error.invalid-connector-type";
    public static final String INVALID_PASSWORD_LENGTH = "error.invalid-password-length";
    public static final String NOT_FOUND = "error.not-found";
    public static final String FORBIDDEN = "error.forbidden";
    public static final String INVALID_REQUEST = "error.invalid-request";
    public static final String REQUEST_FAILED = "error.request-failed";
    public static final String INTERNAL_ERROR = "error.internal";
    public static final String STATION_CHAT_UNAVAILABLE = "error.station-chat-unavailable";
    public static final String STATION_CHAT_LIMIT = "error.station-chat-limit";

    private ErrorCodes() {
    }
}
