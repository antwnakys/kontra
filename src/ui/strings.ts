/** All text the player sees. Keep it here, in Greek. */
export const strings = {
  loading: 'Φόρτωση…',
  speedUnit: 'χλμ/ώ',
  keyboardNeeded: 'Προς το παρόν χρειάζεσαι πληκτρολόγιο για να οδηγήσεις.',
  startError: 'Το παιχνίδι δεν μπόρεσε να ξεκινήσει. Δοκίμασε άλλον browser ή ενεργοποίησε την επιτάχυνση γραφικών (WebGL).',
  controls: [
    ['W / S', 'Γκάζι / Φρένο και όπισθεν'],
    ['A / D', 'Τιμόνι'],
    ['Space', 'Χειρόφρενο'],
    ['R', 'Επιστροφή στην αφετηρία'],
  ],
} as const;
