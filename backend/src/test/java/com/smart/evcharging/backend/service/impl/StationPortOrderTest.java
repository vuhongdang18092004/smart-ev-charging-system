package com.smart.evcharging.backend.service.impl;

import static org.junit.jupiter.api.Assertions.*;
import java.util.Arrays;
import java.util.Comparator;
import java.util.List;
import org.junit.jupiter.api.Test;

class StationPortOrderTest {
    @Test
    void sortsPortNumbersNumericallyAndPlacesUnknownCodesLast() {
        var codes = Arrays.asList("#10", "#2", "#1", "A-12", null, "unknown");
        var ordered = codes.stream().sorted(Comparator.comparingInt(StationServiceImpl::portNumber)).toList();
        assertEquals(Arrays.asList("#1", "#2", "#10", "A-12", null, "unknown"), ordered);
        assertEquals(Integer.MAX_VALUE, StationServiceImpl.portNumber("#999999999999999999999"));
    }
}
