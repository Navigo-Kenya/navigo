// components/app/place/placeIcons.ts
//
// An icon for every detail a place can have (the api's config/places.php
// fields) and for each section, so the place sheet reads at a glance. A detail
// without its own icon takes its section's, then a plain information mark.
import type { IconName } from "@/components/icons/Icon";

const FIELD: Record<string, IconName> = {
  // Getting there
  main_entrance: "enter", drop_off: "car", gate_rules: "shield-checkmark", boda_inside: "motorbike",
  parking: "car", parking_fee: "cash", gates: "enter", public_access: "enter",
  // Visiting
  visiting_hours: "time", appointment: "calendar", bring: "document-text", entry_fee: "ticket",
  dress_code: "person", age_limit: "alert-circle", photography: "camera",
  // Paying and booking
  payment_methods: "card", mpesa_till: "cash", price_range: "pricetag", booking: "calendar",
  booking_url: "globe", whatsapp: "chatbubbles", delivery: "bicycle", email: "mail",
  // Food and nights out
  cuisines: "restaurant", dietary: "leaf", serves_alcohol: "restaurant", music: "musical-notes",
  events: "calendar", cover_charge: "ticket", happy_hour: "time", table_booking: "calendar",
  // Studies
  ownership: "business", curriculum: "school", levels: "school", boarding: "bed", gender: "people",
  school_code: "document-text", school_transport: "bus", fees_per_term: "cash", accreditation: "shield-checkmark",
  faculties: "school", intakes: "calendar", study_modes: "time", hostels: "bed", student_population: "people",
  // Staying and living
  stars: "star", check_in: "time", check_out: "time", amenities: "wifi", residents: "people", units: "home",
  residence_amenities: "wifi", near_campuses: "school", visitor_policy: "people", managed_by: "briefcase", viewing: "calendar",
  // Care
  keph_level: "medkit", insurance: "shield-checkmark", specialties: "medkit", ambulance: "car", emergency_24h: "medkit",
  // Outdoors, worship, offices
  park_fees: "ticket", activities: "walk", facilities: "home", park_rules: "information-circle",
  denomination: "people", service_times: "time", languages: "chatbubbles",
  services_offered: "briefcase", parent_body: "business", jurisdiction: "map", focus_areas: "heart",
  registration: "document-text", branch: "shield-checkmark",
  // Accessibility and safety
  step_free: "accessibility", accessible_toilet: "accessibility", lift: "arrow-up",
  security_guards: "shield-checkmark", lit_at_night: "sparkles",
  // At a stage
  shelter: "home", seating: "people", lighting: "sparkles", toilets_nearby: "location", vendors: "storefront",
  marshals: "people", fare_payment: "cash", busy_hours: "time", night_safety: "shield-checkmark", boarding_tips: "information-circle",
};

const SECTION: Record<string, IconName> = {
  about: "information-circle", arrival: "navigate-circle", visiting: "time", business: "storefront",
  education: "school", stay: "bed", residence: "home", nightlife: "musical-notes", health: "medkit",
  outdoors: "leaf", worship: "people", government: "business", military: "shield-checkmark",
  stop: "bus", accessibility: "accessibility", safety: "shield-checkmark",
};

export const sectionIcon = (key: string): IconName => SECTION[key] ?? "information-circle";

export const fieldIcon = (key: string, section?: string): IconName =>
  FIELD[key] ?? (section ? sectionIcon(section) : "information-circle");
