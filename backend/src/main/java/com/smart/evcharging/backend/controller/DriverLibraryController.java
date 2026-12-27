package com.smart.evcharging.backend.controller;

import com.smart.evcharging.backend.common.base.BaseController;
import com.smart.evcharging.backend.service.DriverLibraryService;
import com.smart.evcharging.backend.repository.SavedTripDetailRepository;
import java.security.Principal;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Pageable;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequiredArgsConstructor
@RequestMapping("/api/v1")
public class DriverLibraryController extends BaseController {
    private final DriverLibraryService library;
    private final SavedTripDetailRepository savedTripDetails;

    @GetMapping("/favorites")
    public ResponseEntity<?> favorites(Principal user, Pageable page) {
        return ok(library.favorites(library.driver(user.getName()), Math.toIntExact(page.getOffset()), page.getPageSize()));
    }
    @PutMapping("/favorites/{id}")
    public ResponseEntity<Void> add(Principal user,@PathVariable UUID id) {
        library.favorite(library.driver(user.getName()),id,true);
        return ResponseEntity.noContent().build();
    }
    @DeleteMapping("/favorites/{id}")
    public ResponseEntity<Void> remove(Principal user,@PathVariable UUID id) {
        library.favorite(library.driver(user.getName()),id,false);
        return ResponseEntity.noContent().build();
    }
    @GetMapping("/saved-trips")
    public ResponseEntity<?> trips(Principal user, Pageable page,@RequestParam(required=false) String keyword) {
        return ok(library.trips(library.driver(user.getName()),keyword,Math.toIntExact(page.getOffset()),page.getPageSize()));
    }
    @GetMapping("/saved-trips/{id}")
    public ResponseEntity<?> trip(Principal user, @PathVariable UUID id) {
        return ok(savedTripDetails.find(library.driver(user.getName()), id));
    }
    @DeleteMapping("/saved-trips/{id}")
    public ResponseEntity<Void> deleteTrip(Principal user, @PathVariable UUID id) {
        library.deleteTrip(library.driver(user.getName()), id);
        return ResponseEntity.noContent().build();
    }
}
