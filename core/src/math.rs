//! Small tools. They behave as their counterparts in JavaScript do, which the courses are written in.
pub use libm::{atan2, cos, exp, floor, hypot, pow, sin, sqrt};

pub fn clamp(v: f64, a: f64, b: f64) -> f64 {
    if v < a {
        a
    } else if v > b {
        b
    } else {
        v
    }
}
pub fn lerp(a: f64, b: f64, t: f64) -> f64 {
    a + (b - a) * t
}
/// -1, 0 or 1. Zero has no sign here, unlike `f64::signum`.
pub fn sign(v: f64) -> f64 {
    if v > 0.0 {
        1.0
    } else if v < 0.0 {
        -1.0
    } else {
        0.0
    }
}
pub fn sq(v: f64) -> f64 {
    v * v
}
/// Yes and no are kept as 1 and 0, because the game reads the same memory.
pub fn flag(v: bool) -> f64 {
    if v { 1.0 } else { 0.0 }
}
pub fn yes(v: f64) -> bool {
    v != 0.0
}
