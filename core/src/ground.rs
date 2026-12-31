//! The ground under the tyres. The game's own is a strip: one line of road with what lies on it, sampled every few centimetres
//! by the course code, less what tyres have pressed into it. The tests of the specification bring surfaces of their own.
use crate::math::*;
use crate::soil::{Bed, Soil};

/// What the truck asks of any surface. `s`: metres along the road, `l`: metres across it.
pub trait Surface {
    /// Height of the ground, prints included.
    fn height(&mut self, s: f64, l: f64) -> f64;
    /// 1 on bare rock, 0 on soil.
    fn rock(&mut self, s: f64, l: f64) -> f64;
    fn wet(&mut self, s: f64) -> f64;
    fn grip(&mut self, s: f64) -> f64;
    /// 1 on packed snow, 2 on ice.
    fn cold(&mut self, s: f64) -> f64;
    /// How loose the soil is, where that does not follow from the grip.
    fn loose(&mut self, s: f64) -> Option<f64>;
    /// How far dry sand or fresh snow gives way under a tyre, 0 to 1.
    fn soft(&mut self, s: f64) -> f64;
    /// The soft layer on the road, if there is one.
    fn bed(&mut self, s: f64) -> Option<Bed>;
    /// Slope of the road before anyone drove on it.
    fn natural(&mut self, s: f64, l: f64) -> f64;
    /// Depth already pressed in at this place, m.
    fn print(&mut self, s: f64, l: f64) -> f64;
    /// `slump`: how steep the walls of a hole stand before they slide in. 0: they stand upright.
    fn press(&mut self, s: f64, l: f64, half: f64, depth: f64, share: f64, slump: f64);
    /// Height of the water, or -infinity on dry land.
    fn water(&mut self, s: f64) -> f64;
    /// Grip on a test pad of asphalt, ice and so on. Nothing sinks there.
    fn pad(&mut self, s: f64, l: f64) -> Option<f64>;
}

/// Distance between two samples of a strip, and between two cells of the ruts, m.
pub const FINE: f64 = 0.04;
pub const CELL: f64 = 0.15;
/// The strip begins this far before the start of the course.
pub const BEFORE: f64 = 40.0;

/// Numbers per sample: rock, wet, grip, loose, soft, cold, which soil (0: none), how much of the track it covers.
pub const PROPS: usize = 8;

/// A layer of soft ground that some samples name.
#[derive(Clone, Copy, Debug, Default)]
pub struct Layer {
    pub soil: Soil,
    pub depth: f64,
}

pub struct Strip {
    pub line: Vec<f64>,
    pub props: Vec<f32>,
    pub layers: Vec<Layer>,
    /// Middle and water level of each ford.
    pub fords: Vec<[f64; 2]>,
    pub prints: Vec<f32>,
    pub used: bool,
    /// Goes up when a print changes, so the picture knows when to redraw.
    pub version: u32,
}

impl Strip {
    pub fn new(samples: usize, cells: usize) -> Self {
        Strip { line: vec![0.0; samples], props: vec![0.0; samples * PROPS], layers: Vec::new(), fords: Vec::new(), prints: vec![0.0; cells], used: false, version: 0 }
    }
    fn spot(&self, s: f64) -> (usize, f64) {
        let at = clamp((s + BEFORE) / FINE, 0.0, (self.line.len() - 2) as f64);
        let i = at as usize;
        (i, at - i as f64)
    }
    fn prop(&self, s: f64, k: usize) -> f64 {
        let (i, f) = self.spot(s);
        let q = i * PROPS + k;
        self.props[q] as f64 * (1.0 - f) + self.props[q + PROPS] as f64 * f
    }
    /// For what has no in-between: the nearest sample.
    fn kind(&self, s: f64, k: usize) -> f64 {
        let (i, f) = self.spot(s);
        self.props[(i + usize::from(f >= 0.5)) * PROPS + k] as f64
    }
    pub fn fresh(&self, s: f64) -> f64 {
        let (i, f) = self.spot(s);
        self.line[i] * (1.0 - f) + self.line[i + 1] * f
    }
    pub fn rut(&self, s: f64) -> f64 {
        if !self.used || s < 0.0 {
            return 0.0;
        }
        let v = s / CELL;
        let b = v as usize;
        if b + 1 >= self.prints.len() {
            return 0.0;
        }
        let g = v - b as f64;
        self.prints[b] as f64 * (1.0 - g) + self.prints[b + 1] as f64 * g
    }
    /// A restart: every rut is gone.
    pub fn heal(&mut self) {
        if self.used {
            self.prints.fill(0.0);
            self.used = false;
            self.version += 1;
        }
    }
}

impl Surface for Strip {
    fn height(&mut self, s: f64, _l: f64) -> f64 {
        self.fresh(s) - self.rut(s)
    }
    fn rock(&mut self, s: f64, _l: f64) -> f64 {
        self.prop(s, 0)
    }
    fn wet(&mut self, s: f64) -> f64 {
        self.prop(s, 1)
    }
    fn grip(&mut self, s: f64) -> f64 {
        self.prop(s, 2)
    }
    fn loose(&mut self, s: f64) -> Option<f64> {
        Some(self.prop(s, 3))
    }
    fn soft(&mut self, s: f64) -> f64 {
        self.prop(s, 4)
    }
    fn cold(&mut self, s: f64) -> f64 {
        self.kind(s, 5)
    }
    fn bed(&mut self, s: f64) -> Option<Bed> {
        let which = self.kind(s, 6) as usize;
        if which == 0 {
            return None;
        }
        let q = self.layers[which - 1];
        Some(Bed { soil: q.soil, depth: q.depth, share: self.prop(s, 7) })
    }
    fn natural(&mut self, s: f64, _l: f64) -> f64 {
        (self.fresh(s + 0.2) - self.fresh(s - 0.2)) / 0.4
    }
    fn print(&mut self, s: f64, _l: f64) -> f64 {
        self.rut(s)
    }
    /// Move every cell under the tread towards `depth` by `share`. Both tyres of an axle press the same rut, once.
    fn press(&mut self, s: f64, l: f64, _half: f64, depth: f64, share: f64, slump: f64) {
        if l < 0.0 {
            return;
        }
        let run = if slump > 0.0 { depth / slump } else { 0.0 };
        let first = floor((s - 0.16 - run) / CELL + 0.5).max(0.0) as usize;
        let last = floor((s + 0.16 + run) / CELL + 0.5).min(self.prints.len() as f64 - 1.0);
        if last < 0.0 {
            return; // before the start of the course
        }
        let mut any = false;
        for (b, cell) in self.prints.iter_mut().enumerate().take(last as usize + 1).skip(first) {
            let old = *cell as f64;
            let deep = if run > 0.0 { depth - slump * ((b as f64 * CELL - s).abs() - 0.24).max(0.0) } else { depth };
            if deep > old {
                *cell = (old + (deep - old) * clamp(share, 0.0, 1.0)) as f32;
                any = true;
            }
        }
        if any {
            self.used = true;
            self.version += 1;
        }
    }
    fn water(&mut self, s: f64) -> f64 {
        self.fords.iter().find(|f| (s - f[0]).abs() < 13.0).map_or(f64::NEG_INFINITY, |f| f[1])
    }
    fn pad(&mut self, _s: f64, _l: f64) -> Option<f64> {
        None
    }
}
