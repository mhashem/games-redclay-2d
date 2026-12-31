//! Soft ground under a tyre: how deep it sinks, how hard the soil holds it back and how much push the soil can take.
//!
//!   Sinkage     Bekker:            pressure = (kc / b + kphi) * depth^n
//!   Flat tyre   Schmid:            a tyre squashed by f and sunk by z rolls like a rigid wheel with a larger circle
//!   Drag        Bekker:            the work of pressing the rut, per metre
//!   Push        Mohr-Coulomb:      cohesion * area + load * tan(phi) is the most the soil can take
//!               Janosi-Hanamoto:   it gives that only once it has been sheared some way, K
//!   Digging     Lyasko:            a tyre that slips sinks (1 + i) / (1 - i / 2) times as deep
//!
//! `docs/NUMBERS.md` says where the soils come from. SI units: N, m, Pa.
use crate::math::*;

#[repr(C)]
#[derive(Clone, Copy, Debug, Default)]
pub struct Soil {
    /// How the soil hardens with depth, and its two stiffnesses, N/m^(n+1) and N/m^(n+2).
    pub n: f64,
    pub kc: f64,
    pub kphi: f64,
    /// Cohesion (Pa), inner friction as tan(phi), and the shear way after which it pushes back fully, m.
    pub c: f64,
    pub tan: f64,
    pub k: f64,
    /// Grip of the firm ground below the soft layer.
    pub floor: f64,
}

/// What lies on the road at one place: which soil, how thick, and how much of the tyre's track it covers (0 to 1).
#[repr(C)]
#[derive(Clone, Copy, Debug, Default)]
pub struct Bed {
    pub soil: Soil,
    pub depth: f64,
    pub share: f64,
}

/// The tyre as the soil meets it: width of the tread and radius (m), and the pressure it puts on a hard road (Pa).
#[derive(Clone, Copy, Debug)]
pub struct Print {
    pub b: f64,
    pub r: f64,
    pub p: f64,
}

#[derive(Clone, Copy, Debug, Default)]
pub struct Sink {
    /// Depth under a tyre that only rolls, and under one that slips, both no deeper than the soft layer.
    pub rest: f64,
    pub depth: f64,
    /// Length of the patch, m.
    pub length: f64,
    /// Part of the load that the soft soil carries; the rest stands on the firm ground below.
    pub carried: f64,
}

/// Sinkage of a rigid wheel of diameter `d` (Bekker).
pub fn rigid(s: &Soil, b: f64, d: f64, n: f64) -> f64 {
    pow(3.0 * n / (b * (3.0 - s.n) * (s.kc / b + s.kphi) * sqrt(d)), 2.0 / (2.0 * s.n + 1.0))
}

/// A soft tyre lies flat and spreads its load, so it sinks less and has more ground to push on.
/// It never presses harder than its air and side walls allow. `slip` from 0 (rolls) to 1 (spins on the spot).
pub fn sink(s: &Soil, t: Print, n: f64, slip: f64, depth: f64) -> Sink {
    // squashed as far as it takes to stand on a hard road with a patch of load / pressure
    let d = 2.0 * t.r;
    let f0 = sq(n / (t.p * t.b) / 2.0) / d;
    let most = pow(t.p / (s.kc / t.b + s.kphi), 1.0 / s.n);
    let (mut z, mut wide) = (rigid(s, t.b, d, n), d);
    for _ in 0..6 {
        let f = f0 / z.max(1e-4);
        wide = d * sq(sqrt(1.0 + f) + sqrt(f));
        z = (z + rigid(s, t.b, wide, n)) / 2.0;
    }
    z = z.min(most);
    let i = clamp(slip.abs(), 0.0, 0.98);
    let dug = z * (1.0 + i) / (1.0 - i / 2.0);
    Sink { rest: z.min(depth), depth: dug.min(depth), length: (t.r * 1.2).min(sqrt(wide * z.min(depth))), carried: if dug > depth { pow(depth / dug, s.n) } else { 1.0 } }
}

/// Force it takes to press the rut from `from` down to `to`, N. A tyre that follows in the rut of another has little left to press.
pub fn drag(s: &Soil, b: f64, from: f64, to: f64) -> f64 {
    if to <= from {
        return 0.0;
    }
    b * (s.kc / b + s.kphi) * (pow(to, s.n + 1.0) - pow(from.max(0.0), s.n + 1.0)) / (s.n + 1.0)
}

/// The most push the ground gives after the tread has sheared it by `j` metres, N.
pub fn push(s: &Soil, t: Print, n: f64, at: &Sink, j: f64) -> f64 {
    let x = j.abs() / s.k;
    let sheared = if x < 1e-4 { x / 2.0 } else { 1.0 - (1.0 - exp(-x)) / x };
    (s.c * t.b * at.length * at.carried + n * at.carried * s.tan) * sheared + n * (1.0 - at.carried) * s.floor
}
