// "Follow the course": a setting that shows an episode only after the lessons it uses are completed.
// Kept with the learner's progress (browser, backup file, synced Drive file); the newest change wins when devices differ.
export type Guided = { on: boolean; at: number };

export const cleanGuided = (raw: any): Guided => ({ on: !!raw?.on, at: Number.isFinite(raw?.at) ? Number(raw.at) : 0 });

export const mergeGuided = (a: Guided | undefined, b: Guided | undefined): Guided => {
    const x = a ? cleanGuided(a) : { on: false, at: 0 };
    const y = b ? cleanGuided(b) : { on: false, at: 0 };
    return y.at > x.at ? y : x;
};
