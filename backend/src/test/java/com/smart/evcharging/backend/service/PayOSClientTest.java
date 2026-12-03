package com.smart.evcharging.backend.service;

import static org.junit.jupiter.api.Assertions.*;

import com.smart.evcharging.backend.common.constants.ErrorCodes;
import com.smart.evcharging.backend.common.exception.CustomBusinessException;
import com.smart.evcharging.backend.config.PayOSProperties;
import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;
import vn.payos.PayOS;
import vn.payos.model.webhooks.WebhookData;

class PayOSClientTest {
    @Test
    void sdkChecksSignatureOnRawJsonWithoutNetworkCalls() {
        String checksum = "fixture-checksum";
        var environment = new MockEnvironment().withProperty("PAYOS_CLIENT_ID", "fixture")
                .withProperty("PAYOS_API_KEY", "fixture").withProperty("PAYOS_CHECKSUM_KEY", checksum);
        var client = new PayOSClient(new PayOSProperties(environment));
        var signingSdk = new PayOS("fixture", "fixture", checksum);
        try {
            var data = WebhookData.builder().orderCode(100001L).amount(10000L).code("00").currency("VND")
                    .description("VIPTEST").accountNumber("fixture").reference("ref").desc("success")
                    .transactionDateTime("2026-12-03 09:00:00").paymentLinkId("link").build();
            String signature = signingSdk.getCrypto().createSignatureFromObj(data, checksum);
            String json = """
                    {"code":"00","desc":"success","success":true,"data":{"orderCode":100001,"amount":10000,
                     "code":"00","currency":"VND","description":"VIPTEST","accountNumber":"fixture","reference":"ref",
                     "desc":"success","transactionDateTime":"2026-12-03 09:00:00","paymentLinkId":"link"},"signature":"%s"}
                    """.formatted(signature);
            assertEquals(100001L, client.verify(json).getOrderCode());
            var error = assertThrows(CustomBusinessException.class, () -> client.verify(json.replace("10000,", "10001,")));
            assertEquals(ErrorCodes.PAYMENT_WEBHOOK_INVALID, error.getCode());
        } finally {
            signingSdk.close();
            client.close();
        }
    }

    @Test
    void missingConfigurationDisablesOnlyPayosOperations() {
        var client = new PayOSClient(new PayOSProperties(new MockEnvironment()));
        var error = assertThrows(CustomBusinessException.class, client::requireCheckoutConfiguration);
        assertEquals(ErrorCodes.PAYMENT_NOT_CONFIGURED, error.getCode());
    }
}
