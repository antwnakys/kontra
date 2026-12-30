/** All text the player sees. Keep it here, in Greek. (Slider names: car/configSliders.ts) */
export const strings = {
  loading: 'Φόρτωση…',
  speedUnit: 'χλμ/ώ',
  nitro: 'Νίτρο',
  points: 'Πόντοι',
  soundOn: 'Ήχος: ναι',
  soundOff: 'Ήχος: όχι',
  keyboardNeeded: 'Προς το παρόν χρειάζεσαι πληκτρολόγιο ή χειριστήριο για να οδηγήσεις.',
  startError:
    'Το παιχνίδι δεν μπόρεσε να ξεκινήσει. Έλεγξε τη σύνδεσή σου και ανανέωσε τη σελίδα, ή δοκίμασε άλλον browser με επιτάχυνση γραφικών (WebGL).',
  controls: [
    ['W / S', 'Γκάζι / Φρένο και όπισθεν'],
    ['A / D', 'Τιμόνι'],
    ['Space', 'Χειρόφρενο'],
    ['Shift', 'Νίτρο (γεμίζει με ντριφτ)'],
    ['R', 'Επιστροφή στην αφετηρία'],
    ['M', 'Ήχος'],
    ['F1', 'Ρυθμίσεις οδήγησης'],
  ],
  debug: {
    title: 'Ρυθμίσεις οδήγησης',
    copy: 'Αντιγραφή ρυθμίσεων',
    copied: 'Αντιγράφηκε',
    copyFailed: 'Δεν αντιγράφηκε',
    reset: 'Επαναφορά',
  },
  credits: {
    button: 'Συντελεστές',
    title: 'Συντελεστές',
    close: 'Κλείσιμο',
    entries: [
      {
        text: 'Το μοντέλο του αυτοκινήτου βασίζεται στο «Car Concept» του Eric Chadwick, © 2024 Darmstadt Graphics Group GmbH, με άδεια CC BY 4.0. Έχει τροποποιηθεί: χωρίς λογότυπα, με νέα χρώματα, θέσεις και εξαρτήματα.',
        links: [
          {
            label: 'Πρωτότυπο',
            url: 'https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/CarConcept',
          },
          { label: 'Άδεια', url: 'https://creativecommons.org/licenses/by/4.0/deed.el' },
        ],
      },
      {
        text: 'Γραφικά: Three.js (MIT). Φυσική: Rapier (Apache 2.0).',
        links: [
          { label: 'Three.js', url: 'https://threejs.org' },
          { label: 'Rapier', url: 'https://rapier.rs' },
        ],
      },
    ],
  },
} as const;
