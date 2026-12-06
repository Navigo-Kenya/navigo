// components/app/place/aspects.ts
//
// What a kind of place is rated on (the API's schema keys), as words.
export const ASPECT_LABEL: Record<string, string> = {
  food: "Food", service: "Service", value: "Value for money", cleanliness: "Cleanliness", comfort: "Comfort",
  safety: "Safety", care: "Care", waiting: "Waiting time", teaching: "Teaching", facilities: "Facilities",
  music: "Music", nature: "Nature", shops: "Shops", experience: "Experience", security: "Security", management: "Management",
};

export const aspectLabel = (key: string) => ASPECT_LABEL[key] ?? key.charAt(0).toUpperCase() + key.slice(1);

export const RATING_WORDS = ["", "Poor", "Fair", "Good", "Very good", "Excellent"];
