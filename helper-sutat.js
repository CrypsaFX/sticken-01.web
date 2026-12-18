/* =========================================================
   HELPER SUTAT - konfigurasi khusus hero SUTAT (admin)
   - grid sprite: sheet 3 kolom x 2 baris (6 pose)
   - pemetaan pose: gerakan game -> sel sprite SUTAT
   - ULT: durasi dan pengali damage
   ========================================================= */
window.SUTAT_CONFIG = {
  grid: { cols: 3, rows: 2, aspect: 896 / 756 },
  poses: {
    IDLE:  [0, 0], // berdiri siaga
    DASH:  [1, 0], // maju cepat
    LP:    [0, 0], // jab kiri
    RP:    [1, 0], // ayunan berat
    LK:    [2, 0], // tebasan melompat
    RK:    [0, 1], // tendangan rendah
    BLOCK: [1, 1], // bertahan
    HIT:   [2, 1]  // terkena pukulan
  },
  ult: { duration: 4, damageMul: 1.6 }
};
