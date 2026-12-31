//! Loose rocks and branches lying on the obstacles. A tyre climbs over them and shoves them along.
use crate::ground::Surface;
use crate::math::*;
use crate::truck::{G, SLICES, STEP};

/// Things further than this from the truck sleep.
const REACH: f64 = 9.0;

/// Read by the picture straight from memory, so all of it is numbers.
#[repr(C)]
#[derive(Clone, Copy, Debug, Default)]
pub struct Thing {
    /// Radius, length across the road (0 for a rock) and mass.
    pub r: f64,
    pub len: f64,
    pub mass: f64,
    pub s: f64,
    pub l: f64,
    pub y: f64,
    pub vs: f64,
    pub vy: f64,
    pub turn: f64,
    /// Where it lay at the start.
    pub home: f64,
    /// What tyres pressed on it since the last step.
    pub fs: f64,
    pub fy: f64,
}
pub const THING: usize = size_of::<Thing>() / 8;

#[derive(Default)]
pub struct Loose {
    pub things: Vec<Thing>,
    active: Vec<usize>,
    /// On the game's one line of ground nothing lies beside anything else.
    flat: bool,
}

fn rest(o: &Thing, g: &mut impl Surface) -> f64 {
    g.height(o.s, o.l) + o.r * 0.7
}

impl Loose {
    pub fn new(things: Vec<Thing>, flat: bool) -> Self {
        Loose { active: Vec::with_capacity(things.len()), things, flat }
    }
    pub fn reset(&mut self, g: &mut impl Surface) {
        for o in &mut self.things {
            (o.s, o.vs, o.vy, o.fs, o.fy) = (o.home, 0.0, 0.0, 0.0, 0.0);
            o.y = rest(o, g);
        }
        self.active.clear();
    }
    /// Pick what lies near the truck. Everything else sleeps.
    pub fn wake(&mut self, s: f64) {
        self.active.clear();
        for (i, o) in self.things.iter().enumerate() {
            if (o.s - s).abs() < REACH {
                self.active.push(i);
            }
        }
    }
    pub fn near(&self, s: f64) -> bool {
        self.active.iter().any(|&i| (self.things[i].s - s).abs() < 0.9)
    }
    /// Highest point of whatever lies at this place, or -infinity.
    pub fn top(&self, s: f64, l: f64) -> f64 {
        let mut h = f64::NEG_INFINITY;
        for &i in &self.active {
            let o = &self.things[i];
            let across = if self.flat {
                0.0
            } else if o.len > 0.0 {
                ((l - o.l).abs() - o.len / 2.0).max(0.0)
            } else {
                l - o.l
            };
            let d2 = sq(s - o.s) + across * across;
            let r = if o.len > 0.0 { o.r } else { o.r * 0.9 };
            if d2 < r * r {
                h = h.max(o.y + sqrt(r * r - d2));
            }
        }
        h
    }
    /// The share of a tyre's force that the thing under it gets back.
    pub fn push(&mut self, s: f64, l: f64, fs: f64, fy: f64) {
        let (mut best, mut d) = (None, 0.45);
        for &i in &self.active {
            let o = &self.things[i];
            let q = hypot(o.s - s, if self.flat { 0.0 } else { ((o.l - l).abs() - o.len / 2.0).max(0.0) });
            if q < d {
                (best, d) = (Some(i), q);
            }
        }
        if let Some(i) = best {
            self.things[i].fs += fs;
            self.things[i].fy += fy;
        }
    }
    /// One step of the game. The pushes of its slices were added up since the last one.
    pub fn step(&mut self, g: &mut impl Surface) {
        let dt = STEP;
        for &i in &self.active {
            let o = &mut self.things[i];
            let low = rest(o, g);
            let (fs, press) = (o.fs / SLICES as f64, (-o.fy / SLICES as f64).max(0.0));
            (o.fs, o.fy) = (0.0, 0.0);
            if o.y > low + 0.01 {
                o.vy -= G * dt;
                o.y += o.vy * dt;
                if o.y < low {
                    (o.y, o.vy) = (low, 0.0);
                }
            } else {
                (o.y, o.vy) = (low, 0.0);
                let slope = clamp((g.height(o.s + 0.1, o.l) - g.height(o.s - 0.1, o.l)) / 0.2, -1.5, 1.5);
                let weight = o.mass * G + press;
                let drive = fs - weight * slope / (1.0 + slope * slope);
                let hold = [0.8, 0.35, 0.15][g.cold(o.s) as usize] * weight;
                if o.vs.abs() < 0.02 && drive.abs() < hold {
                    o.vs = 0.0;
                    continue;
                }
                let way = if yes(o.vs) { sign(o.vs) } else { sign(drive) };
                let v = o.vs + (drive - way * hold) / o.mass * dt;
                o.vs = if yes(o.vs) && v * o.vs < 0.0 && drive.abs() < hold { 0.0 } else { clamp(v, -3.0, 3.0) };
            }
            o.s += o.vs * dt;
            o.turn += o.vs * dt / o.r;
        }
    }
}
