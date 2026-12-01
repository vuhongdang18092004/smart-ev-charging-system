package com.smart.evcharging.backend.service.ai;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

import com.smart.evcharging.backend.repository.EvKnowledgeRepository;
import com.smart.evcharging.backend.repository.EvKnowledgeRepository.Access;
import com.smart.evcharging.backend.repository.EvKnowledgeRepository.Model;
import com.smart.evcharging.backend.service.StationService;
import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;

class EvKnowledgeToolsTest {
    private final EvKnowledgeRepository repository=mock(EvKnowledgeRepository.class);
    private final StationService stations=mock(StationService.class);
    private final ObjectMapper json=new ObjectMapper();
    private final EvKnowledgeTools factory=new EvKnowledgeTools(repository,stations,json,
            new AiSecrets(GeminiClientTest.properties("test")));
    private final AiTools tools=new AiTools(List.of(factory.aiEvDetails(),factory.aiEvCompare(),
            factory.aiEvCompatibility(),factory.aiEvCost(),factory.aiEvTime(),factory.aiEvRange()));
    private final UUID driver=UUID.randomUUID();
    private final UUID model=UUID.randomUUID();
    private final UUID brand=UUID.randomUUID();
    private final AiTools.Invocation invocation=new AiTools.Invocation(driver,UUID.randomUUID(),"test",
            new StationToolSession(null,null));
    private final CancellationToken token=new CancellationToken();

    @BeforeEach
    void setup() {
        when(repository.driver(driver)).thenReturn(true);
        var spec=new Model(null,model,brand,"ChargeOps","EV Premium",n("60"),n("400"),null,n("6.6"),n("60"));
        when(repository.models("EV Premium",null,null)).thenReturn(List.of(spec));
        when(repository.models(null,null,model)).thenReturn(List.of(spec));
    }

    @Test
    void costAndTimeReuseVerifiedModelWithoutCallingMapsOrStations() {
        var cost=call("estimate_charging_cost","""
                {"vehicle_name":"EV Premium","initial_soc":0.2,"target_soc":0.8,"price_vnd_per_kwh":4000}
                """);
        assertEquals(36,cost.path("energy_required_kwh").asInt());
        assertEquals(144000,cost.path("estimated_cost_vnd").asInt());
        assertEquals("USER_HYPOTHETICAL",cost.path("price_source").asText());
        var time=call("estimate_charging_time","""
                {"previous_vehicle":true,"initial_soc":0.2,"target_soc":0.8,"charging_type":"DC","connector_power_kw":120}
                """);
        assertEquals(60,time.path("effective_power_kw").asInt());
        assertEquals(36,time.path("ideal_minutes").asInt());
        verifyNoInteractions(stations);
    }

    @Test
    void resolvesOwnedVehicleAgainOnFollowUpAndValidatesReserve() {
        var owned=UUID.randomUUID();
        var spec=new Model(owned,model,brand,"ChargeOps","EV Premium",n("60"),n("400"),null,null,null);
        when(repository.ownedModels(driver,null,"commute",null,null)).thenReturn(List.of(spec));
        when(repository.ownedModels(driver,owned,null,null,null)).thenReturn(List.of(spec));
        assertEquals("SUCCESS",call("get_vehicle_model_details","{\"nickname\":\"commute\"}").path("status").asText());
        var range=call("estimate_remaining_range","{\"previous_vehicle\":true,\"current_soc\":0.3,\"reserve_soc\":0.4}");
        assertEquals("ESTIMATED_FROM_NEDC",range.path("consumption_source").asText());
        assertEquals(120,range.path("estimated_range_km").asInt());
        assertEquals(0,range.path("estimated_range_after_reserve_km").asInt());
        verify(repository).ownedModels(driver,owned,null,null,null);
    }

    @Test
    void rejectsUnverifiedDataAndTools() {
        assertThrows(StationAiTools.Unresolved.class,()->call("estimate_remaining_range",
                "{\"vehicle_name\":\"EV Premium\",\"current_soc\":30}"));
        assertThrows(StationAiTools.Unresolved.class,()->call("get_vehicle_model_details",
                "{\"vehicle_name\":\"EV Premium\",\"user_id\":\"untrusted\"}"));
        assertThrows(RuntimeException.class,()->call("execute_station_suggestion","{}"));
        assertThrows(RuntimeException.class,()->call("get_database_schema","{}"));
        assertEquals("TARGET_MUST_EXCEED_INITIAL_SOC",call("estimate_charging_cost",
                "{\"vehicle_name\":\"EV Premium\",\"initial_soc\":0.8,\"target_soc\":0.2}").path("status").asText());
    }

    @Test
    void inheritedAndOverridePolicyKeepOperatorRestrictions() {
        assertTrue(EvKnowledgeTools.brandAllowed(new Access(true,"inherit","open_to_specific",true)));
        assertFalse(EvKnowledgeTools.brandAllowed(new Access(true,"open_to_all","open_to_specific",false)));
        assertFalse(EvKnowledgeTools.brandAllowed(new Access(true,"closed","open_to_all",true)));
        assertNull(EvKnowledgeTools.brandAllowed(new Access(true,"inherit",null,false)));
    }

    @Test
    void comparisonPreservesMissingValuesAndAsksToDisambiguateVersions() {
        var base=new Model(null,UUID.randomUUID(),brand,"ChargeOps","EV Base",n("48"),n("320"),n("0.16"),null,null);
        var premium=repository.models("EV Premium",null,null).getFirst();
        when(repository.models("EV Base",null,null)).thenReturn(List.of(base));
        when(repository.models("EV",null,null)).thenReturn(List.of(base,premium));
        assertEquals("AMBIGUOUS_VEHICLE",call("get_vehicle_model_details","{\"vehicle_name\":\"EV\"}").path("status").asText());
        var comparison=call("compare_vehicle_models","{\"vehicle_names\":[\"EV Base\",\"EV Premium\"]}").path("vehicles");
        assertEquals(2,comparison.size());
        assertTrue(comparison.get(0).path("dc_max_power_kw").isNull());
        assertEquals("CATALOG",comparison.get(0).path("consumption_source").asText());
        assertEquals(400,comparison.get(1).path("range_nedc_km").asInt());
        assertThrows(StationAiTools.Unresolved.class,()->call("compare_vehicle_models",
                "{\"vehicle_names\":[\"A\",\"B\",\"C\",\"D\"]}"));
    }

    @Test
    void honorsAcPowerAndDoesNotInventMissingPriceOrBattery() {
        var ac=call("estimate_charging_time","""
                {"vehicle_name":"EV Premium","initial_soc":0.2,"target_soc":0.8,"charging_type":"AC","connector_power_kw":3}
                """);
        assertEquals(720,ac.path("ideal_minutes").asInt());
        var energy=call("estimate_charging_cost","{\"vehicle_name\":\"EV Premium\",\"initial_soc\":0.2,\"target_soc\":0.8}");
        assertEquals("PRICE_MISSING",energy.path("price_status").asText());
        assertFalse(energy.has("estimated_cost_vnd"));
        var missing=new Model(null,UUID.randomUUID(),brand,"ChargeOps","Incomplete",null,null,null,null,null);
        when(repository.models("Incomplete",null,null)).thenReturn(List.of(missing));
        assertEquals("BATTERY_CAPACITY_MISSING",call("estimate_remaining_range",
                "{\"vehicle_name\":\"Incomplete\",\"current_soc\":0}").path("status").asText());
    }

    @Test
    void changingChargingTypeDoesNotReusePreviousConnectorPower() {
        var dc=call("estimate_charging_time","""
                {"vehicle_name":"EV Premium","initial_soc":0.2,"target_soc":0.8,"charging_type":"DC","connector_power_kw":120}
                """);
        assertEquals("SUCCESS",dc.path("status").asText());
        var ac=call("estimate_charging_time","""
                {"previous_vehicle":true,"previous_calculation":true,"charging_type":"AC"}
                """);
        assertEquals("POWER_AND_CHARGING_TYPE_REQUIRED",ac.path("status").asText());
    }

    private tools.jackson.databind.JsonNode call(String name,String args) {
        return tools.execute(name,invocation,json.readTree(args),token).output();
    }

    private static BigDecimal n(String value) { return new BigDecimal(value); }
}
