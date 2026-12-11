// Names for the optional voice details that recorders choose (see worker/src/index.js for the allowed values).
export type Profile = { pitch?: string; gender?: string; tongue?: string; region?: string };

export const TONGUE_LABELS: Record<string, string> = {
    "manila-ncr": "Manila (NCR)",
    batangas: "Batangas",
    cavite: "Cavite",
    "laguna-quezon": "Laguna / Quezon",
    bulacan: "Bulacan",
    "tagalog-other": "another Tagalog-speaking region",
    bikol: "Bikol",
    cebuano: "Cebuano",
    hiligaynon: "Hiligaynon",
    waray: "Waray",
    ilocano: "Ilocano",
    kapampangan: "Kapampangan",
    "caviteno-chavacano": "Caviteño (Chavacano)",
    "zamboangueno-chavacano": "Zamboangueño (Chavacano)",
    other: "another language",
};

/** Mother tongues that mean "Tagalog is my first language" (the person gave their Tagalog-speaking region). */
export const TAGALOG_TONGUES = ["manila-ncr", "batangas", "cavite", "laguna-quezon", "bulacan", "tagalog-other"];

export const isMotherTagalog = (p: Profile | undefined): boolean => !!p?.tongue && TAGALOG_TONGUES.includes(p.tongue);

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** A full sentence-like description, for the admin. */
export function describeProfile(p: Profile): string {
    const parts = [
        p.pitch && `${p.pitch} voice`,
        p.gender,
        p.tongue && (isMotherTagalog(p) ? `Tagalog mother tongue, ${TONGUE_LABELS[p.tongue]}` : `Tagalog as second language, mother tongue ${TONGUE_LABELS[p.tongue] ?? p.tongue}`),
        p.region && `speaks mostly in ${cap(p.region)}`,
    ].filter(Boolean);
    return parts.length ? parts.join(", ") : "no details given";
}

/** A short name for learners, such as "Lower voice, male, Batangas". Null when the speaker gave no details. */
export function shortName(p: Profile): string | null {
    const parts = [
        p.pitch && `${cap(p.pitch)} voice`,
        p.gender && (p.pitch ? p.gender : cap(p.gender)),
        p.tongue && (isMotherTagalog(p) ? TONGUE_LABELS[p.tongue] : `${TONGUE_LABELS[p.tongue] ?? p.tongue} speaker`),
    ].filter(Boolean) as string[];
    return parts.length ? parts.join(", ") : null;
}
