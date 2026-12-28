package com.smart.evcharging.backend.config;

import com.smart.evcharging.backend.common.constants.DomainValues;
import com.smart.evcharging.backend.repository.UserAccountRepository;
import com.smart.evcharging.backend.repository.AuthSessionRepository;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpMethod;
import org.springframework.security.authentication.ProviderManager;
import org.springframework.security.authentication.dao.DaoAuthenticationProvider;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.crypto.factory.PasswordEncoderFactories;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;

@Configuration(proxyBeanMethods = false)
public class SecurityConfig {
    private static final String TRIP_SUGGESTION = "/api/v1/trips/*/suggest-stations";
    private static final String STATION_SUGGESTION = "/api/v1/suggestions/stations";
    private static final String SAVE_TRIP = "/api/v1/trips";
    private static final String PREVIEW_TRIP = "/api/v1/trips/preview";
    private static final String TRIP_PROGRESS = "/api/v1/trips/progress";
    private static final String PAYOS_WEBHOOK = "/api/webhooks/payos";
    private static final String[] DRIVER_PAYMENTS = {"/api/membership/**", "/api/payments/**"};
    private static final String STATION_CHAT = "/api/v1/station-chat/**";
    private static final String[] ADMIN_PAYMENTS = {"/api/admin/membership/**", "/api/admin/payments"};
    private static final String BLOG_MANAGEMENT = "/api/blog-posts/**";
    private static final String PUBLIC_BLOG = "/api/public/blog-posts/**";
    private static final String BLOG_APPROVE = "/api/blog-posts/*/approve";
    private static final String BLOG_REJECT = "/api/blog-posts/*/reject";
    private static final String BLOG_SUBMIT = "/api/blog-posts/*/submit";

    @Bean
    @Order(0)
    @ConditionalOnProperty(name="app.auth.enabled", havingValue="true")
    SecurityFilterChain jwtSecurityFilterChain(HttpSecurity http, AuthProperties properties, AuthTokenCodec codec,
            UserAccountRepository users, AuthSessionRepository sessions) throws Exception {
        if (properties.legacyBasicEnabled()) {
            http.httpBasic(Customizer.withDefaults());
        }
        return stateless(http)
                .addFilterBefore(new BearerSessionFilter(codec, users, sessions), UsernamePasswordAuthenticationFilter.class)
                .exceptionHandling(errors -> errors.accessDeniedHandler((request, response, exception) -> response.setStatus(403))
                        .authenticationEntryPoint((request, response, exception) -> {
                    response.setHeader("WWW-Authenticate", "Bearer");
                    response.setStatus(401);
                }))
                .authorizeHttpRequests(rules -> rules
                        .requestMatchers(HttpMethod.POST, "/api/auth/register", "/api/auth/verify-email",
                                "/api/auth/resend-otp", "/api/auth/login", "/api/auth/refresh", "/api/auth/logout",
                                "/api/auth/forgot-password", "/api/auth/reset-password").permitAll()
                        .requestMatchers(HttpMethod.POST, PAYOS_WEBHOOK).permitAll()
                        .requestMatchers(DRIVER_PAYMENTS).hasRole("DRIVER")
                        .requestMatchers(STATION_CHAT).hasRole("DRIVER")
                        .requestMatchers(ADMIN_PAYMENTS).hasRole("ADMIN")
                        .requestMatchers(HttpMethod.GET, "/api/dashboard/admin").hasRole("ADMIN")
                        .requestMatchers(HttpMethod.GET, "/api/dashboard/operator").hasRole("OPERATOR")
                        .requestMatchers(HttpMethod.GET, PUBLIC_BLOG).permitAll()
                        .requestMatchers(HttpMethod.POST, BLOG_APPROVE, BLOG_REJECT).hasRole("ADMIN")
                        .requestMatchers(HttpMethod.POST, BLOG_SUBMIT).hasRole("OPERATOR")
                        .requestMatchers(BLOG_MANAGEMENT).hasAnyRole("ADMIN", "OPERATOR")
                        .requestMatchers("/api/operators/*/logo", "/api/operators/me").hasAnyRole("ADMIN", "OPERATOR")
                        .requestMatchers(HttpMethod.GET, "/api/vehicle-options", "/api/vehicle-options/**").hasRole("DRIVER")
                        .requestMatchers("/api/auth/me").hasAnyRole("ADMIN", "OPERATOR", "DRIVER")
                        .requestMatchers(HttpMethod.POST, "/api/operators").denyAll()
                        .requestMatchers(HttpMethod.POST, TRIP_SUGGESTION, STATION_SUGGESTION, STATION_SUGGESTION + "/route", SAVE_TRIP, PREVIEW_TRIP, TRIP_PROGRESS).hasRole("DRIVER")
                        .requestMatchers(HttpMethod.POST, "/api/feedback/images").hasRole("DRIVER")
                        .requestMatchers(HttpMethod.GET, "/api/stations/*/reviews/me").hasRole("DRIVER")
                        .requestMatchers(HttpMethod.POST, "/api/stations/*/reviews", "/api/stations/*/reports")
                                .hasAnyRole("ADMIN", "USER", "DRIVER")
                        .requestMatchers(HttpMethod.GET, "/api/stations/*/reviews", "/api/reviews/*")
                                .hasAnyRole("ADMIN", "USER", "DRIVER")
                        .requestMatchers("/api/user-vehicles/**", "/api/vehicle-options", "/api/v1/favorites/**", "/api/v1/saved-trips", "/api/v1/saved-trips/*").hasRole("DRIVER")
                        .requestMatchers(HttpMethod.GET, "/api/stations", "/api/stations/*").hasAnyRole("ADMIN", "USER", "OPERATOR", "DRIVER")
                        .requestMatchers(HttpMethod.GET, "/api/brands", "/api/operators", "/api/connector-types").hasAnyRole("ADMIN", "USER", "OPERATOR")
                        .requestMatchers(HttpMethod.POST, "/api/stations", "/api/stations/*/images", "/api/stations/*/connectors").hasAnyRole("ADMIN", "USER", "OPERATOR")
                        .requestMatchers(HttpMethod.PUT, "/api/stations/*", "/api/connectors/*").hasAnyRole("ADMIN", "USER", "OPERATOR")
                        .requestMatchers(HttpMethod.DELETE, "/api/stations/*", "/api/connectors/*", "/api/stations/*/images/*").hasAnyRole("ADMIN", "USER", "OPERATOR")
                        .requestMatchers("/api/brands/**", "/api/vehicles-infor/**").hasAnyRole("ADMIN", "OPERATOR")
                        .anyRequest().hasAnyRole("ADMIN", "USER"))
                .build();
    }
    @Bean
    @Order(1)
    @ConditionalOnProperty(name="app.auth.enabled", havingValue="false", matchIfMissing=true)
    SecurityFilterChain vehicleSecurityFilterChain(HttpSecurity http, UserDetailsService configuredAdmin,
            UserAccountRepository users) throws Exception {
        DaoAuthenticationProvider provider = new DaoAuthenticationProvider(new VehicleUserDetailsService(configuredAdmin, users));
        provider.setPasswordEncoder(PasswordEncoderFactories.createDelegatingPasswordEncoder());

        return base(http)
                .securityMatcher(TRIP_SUGGESTION, STATION_SUGGESTION, STATION_SUGGESTION + "/route", SAVE_TRIP, PREVIEW_TRIP, TRIP_PROGRESS,
                        BLOG_MANAGEMENT, "/api/brands/**", "/api/vehicles-infor/**", "/api/user-vehicles/**", "/api/vehicle-options", "/api/vehicle-options/**")
                .authenticationManager(new ProviderManager(provider))
                .authorizeHttpRequests(rules -> rules
                        .requestMatchers(HttpMethod.POST, BLOG_APPROVE, BLOG_REJECT).hasRole("ADMIN")
                        .requestMatchers(HttpMethod.POST, BLOG_SUBMIT).hasRole("OPERATOR")
                        .requestMatchers(BLOG_MANAGEMENT, "/api/brands/**", "/api/vehicles-infor/**").hasAnyRole("ADMIN", "OPERATOR")
                        .requestMatchers(HttpMethod.POST, TRIP_SUGGESTION, STATION_SUGGESTION, STATION_SUGGESTION + "/route", SAVE_TRIP, PREVIEW_TRIP, TRIP_PROGRESS)
                                .hasRole(DomainValues.DRIVER_AUTHORITY)
                        .requestMatchers("/api/user-vehicles/**").hasRole(DomainValues.DRIVER_AUTHORITY)
                        .requestMatchers(HttpMethod.GET, "/api/vehicle-options").hasRole(DomainValues.DRIVER_AUTHORITY)
                        .anyRequest().denyAll())
                .build();
    }

    @Bean
    @ConditionalOnProperty(name="app.auth.enabled", havingValue="false", matchIfMissing=true)
    SecurityFilterChain securityFilterChain(HttpSecurity http) throws Exception {
        return base(http).authorizeHttpRequests(rules -> rules
                .requestMatchers(HttpMethod.POST, PAYOS_WEBHOOK).permitAll()
                .requestMatchers(DRIVER_PAYMENTS).denyAll()
                .requestMatchers(STATION_CHAT).denyAll()
                .requestMatchers(ADMIN_PAYMENTS).denyAll()
                .requestMatchers("/api/v1/favorites/**", "/api/v1/saved-trips", "/api/v1/saved-trips/*").denyAll()
                .requestMatchers(HttpMethod.GET, PUBLIC_BLOG).permitAll()
                .anyRequest().authenticated()).build();
    }

    private static HttpSecurity base(HttpSecurity http) throws Exception {
        return stateless(http).httpBasic(Customizer.withDefaults());
    }

    private static HttpSecurity stateless(HttpSecurity http) throws Exception {
        return http
                .csrf(csrf -> csrf.ignoringRequestMatchers("/api/**"))
                .sessionManagement(sessions -> sessions.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .requestCache(AbstractHttpConfigurer::disable);
    }
}
