import type { CarConfig } from './config';

export type NumberKey = { [K in keyof CarConfig]: CarConfig[K] extends number ? K : never }[keyof CarConfig];

export interface Slider {
  label: string;
  min: number;
  max: number;
  step: number;
}

const slider = (label: string, min: number, max: number, step: number): Slider => ({
  label, min, max, step,
});

const drift = {
  handbrakeGrip: slider('Πρόσφυση με χειρόφρενο', 0.05, 1, 0.01),
  handbrakeForce: slider('Δύναμη χειρόφρενου', 0, 15000, 100),
  driftGrip: slider('Πρόσφυση στο ντριφτ', 0.1, 1, 0.01),
  driftEntryAngle: slider('Γωνία έναρξης ντριφτ', 0.05, 0.4, 0.01),
  maxSlipAngle: slider('Μέγιστη γωνία ντριφτ', 0.3, 1.4, 0.01),
  counterSteerAssist: slider('Βοήθεια ανάποδου τιμονιού', 0, 1, 0.01),
  driftControl: slider('Έλεγχος γωνίας με τιμόνι', 0, 40, 0.5),
  driftDamping: slider('Ηρεμία γωνίας', 0, 15, 0.1),
  spinProtection: slider('Προστασία από τετακέ', 0, 80, 1),
  throttleKick: slider('Ντριφτ με το γκάζι', 0, 1.5, 0.05),
  gripRecoveryFast: slider('Επαναφορά: μικρή ολίσθηση (s)', 0.05, 2, 0.05),
  gripRecoverySlow: slider('Επαναφορά: μεγάλη ολίσθηση (s)', 0.05, 2, 0.05),
};
const grip = {
  gripFront: slider('Πρόσφυση μπροστά', 0.3, 3, 0.05),
  gripRear: slider('Πρόσφυση πίσω', 0.3, 3, 0.05),
  gripResponse: slider('Απόκριση ελαστικών', 2, 30, 0.5),
};
const steering = {
  steerAngleLow: slider('Τιμόνι σε χαμηλή ταχύτητα', 0.1, 0.8, 0.01),
  steerAngleHigh: slider('Τιμόνι σε υψηλή ταχύτητα', 0.02, 0.5, 0.01),
  steerAngleDrift: slider('Τιμόνι στο ντριφτ', 0.05, 0.8, 0.01),
  steerHighSpeed: slider('Όριο υψηλής ταχύτητας (m/s)', 10, 70, 1),
  steerResponse: slider('Ταχύτητα τροχών', 2, 30, 0.5),
  steerRampIn: slider('Πλήκτρα: στρίψιμο', 1, 20, 0.5),
  steerRampOut: slider('Πλήκτρα: επιστροφή', 1, 20, 0.5),
  pedalRampIn: slider('Πλήκτρα: πάτημα πεντάλ', 1, 20, 0.5),
  pedalRampOut: slider('Πλήκτρα: άφημα πεντάλ', 1, 20, 0.5),
};
const power = {
  engineForce: slider('Δύναμη κινητήρα', 2000, 25000, 100),
  driveFrontShare: slider('Κίνηση μπροστά (0 = πίσω)', 0, 1, 0.05),
  topSpeed: slider('Τελική ταχύτητα (m/s)', 20, 90, 1),
  reverseTopSpeed: slider('Τελική με όπισθεν (m/s)', 3, 30, 1),
  brakeForce: slider('Δύναμη φρένων', 2000, 30000, 100),
  coastForce: slider('Επιβράδυνση χωρίς γκάζι', 0, 5000, 50),
  overspeedDrag: slider('Αντίσταση πάνω από την τελική', 0, 2000, 10),
  nitroForce: slider('Δύναμη νίτρο', 0, 20000, 100),
  nitroTopSpeed: slider('Τελική με νίτρο (m/s)', 30, 110, 1),
  nitroDuration: slider('Διάρκεια νίτρο (s)', 0.5, 10, 0.1),
  nitroRefillTime: slider('Γέμισμα νίτρο (s)', 0.5, 20, 0.5),
};
const body = {
  mass: slider('Μάζα (kg)', 600, 2500, 10),
  centerOfMassY: slider('Ύψος κέντρου βάρους', -0.5, 0.3, 0.01),
  angularDamping: slider('Απόσβεση περιστροφής', 0, 4, 0.05),
  rollInfluence: slider('Κλίση αμαξώματος', 0, 1, 0.01),
  suspensionTopY: slider('Ύψος στήριξης', -0.2, 0.3, 0.01),
  suspensionRest: slider('Μήκος ανάρτησης', 0.2, 0.8, 0.01),
  suspensionStiffness: slider('Σκληρότητα ανάρτησης', 15000, 120000, 500),
  suspensionDamping: slider('Αμορτισέρ', 500, 12000, 100),
  wheelRadius: slider('Ακτίνα τροχού', 0.25, 0.5, 0.01),
  wheelXFront: slider('Μετατρόχιο μπροστά', 0.6, 1.1, 0.01),
  wheelXRear: slider('Μετατρόχιο πίσω', 0.6, 1.1, 0.01),
  axleZ: slider('Μεταξόνιο', 1, 1.7, 0.01),
};

// TypeScript reports an error here when a handling value has no slider, so the
// panel can never fall behind the config.
const all: Record<NumberKey, Slider> = { ...drift, ...grip, ...steering, ...power, ...body };

/** What the debug panel shows, in order. */
export const SLIDER_GROUPS = [
  { title: 'Ντριφτ', keys: Object.keys(drift) },
  { title: 'Πρόσφυση', keys: Object.keys(grip) },
  { title: 'Τιμόνι και πλήκτρα', keys: Object.keys(steering) },
  { title: 'Κινητήρας, φρένα, νίτρο', keys: Object.keys(power) },
  { title: 'Αμάξωμα και ανάρτηση', keys: Object.keys(body) },
].map(({ title, keys }) => ({
  title,
  sliders: (keys as NumberKey[]).map((key) => ({ key, ...all[key] })),
}));
