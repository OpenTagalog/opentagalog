// Languages shown on the island map in Help. Draft: taken from Wikipedia's "Languages of the Philippines" (its list of
// regional languages and Chavacano varieties) and placed by island group from general knowledge. Not complete.
// Native speakers are welcome to correct it.
export type IslandGroup = "luzon" | "visayas" | "mindanao";

export const GROUP_NAMES: Record<IslandGroup, string> = { luzon: "Luzon", visayas: "Visayas", mindanao: "Mindanao" };

export const GROUP_LANGUAGES: Record<IslandGroup, { mother: string[]; others: string[]; note: string }> = {
    luzon: {
        mother: ["Tagalog, in the area outlined with a dashed line on the map (Metro Manila, Aurora, Bataan, Batangas, Bulacan, Cavite, Laguna, Nueva Ecija, Quezon, Rizal, Marinduque and Mindoro). The outline is a draft."],
        others: ["Ilocano", "Kapampangan", "Pangasinan", "Ibanag", "Ivatan", "Sambal", "Central Bikol (Bicol Region)", "Caviteño (Chavacano)", "Ternateño (Chavacano)"],
        note: "Many more local languages exist in the mountains and the north.",
    },
    visayas: {
        mother: [],
        others: ["Cebuano", "Hiligaynon (Ilonggo)", "Waray", "Kinaray-a", "Aklanon"],
        note: "People here usually speak Tagalog as a second language, so expect a Visayan accent.",
    },
    mindanao: {
        mother: [],
        others: ["Cebuano", "Surigaonon", "Maguindanao", "Maranao", "Tausug", "Yakan", "Zamboangueño (Chavacano)", "Cotabateño (Chavacano)", "Davaoeño (Chavacano)"],
        note: "Many more languages are spoken. Tagalog is a second language here for most people.",
    },
};
