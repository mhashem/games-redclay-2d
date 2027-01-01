//! A truck as data. Every number comes from `trucks.json` or `own-trucks.json`; `src/sim/trucks.ts` works out what follows from them
//! and hands all of it over once, as a list.
use crate::math::*;
use crate::state::numbers;

numbers!(Whole {
    mass,
    sprung,
    i_pitch,
    i_roll,
    lf,
    lr,
    lf_s,
    lr_s,
    cg_s,
    track,
    tilt,
    cda,
    idle,
    redline,
    engine_i,
    /// Drag of the engine with the pedal up, against an ordinary one.
    engine_drag,
    turbo,
    stall,
    /// Share of the torque at a standstill (1: all of it), and gas kept while shifting.
    launch,
    shift_cut,
    lockup,
    reverse,
    last,
    low,
    shift_time,
    /// Share of the torque a centre differential sends to the front, or 0 without one.
    centre,
    /// Most that a friction clutch carries, Nm, or 0 for a torque converter. It starts to take hold at `bite` rpm and holds fully from `grab` on.
    clutch,
    bite,
    grab,
    /// Tallest ratio of a belt drive, or 0 for gears; the first gear is its lowest. It keeps the engine between `belt_slow` rpm with the pedal up
    /// and `belt_fast` on full gas.
    belt,
    belt_slow,
    belt_fast,
    /// Heat that oil, clutch or belt can take, against an ordinary gearbox.
    cool,
    /// Axles that are always locked, as a sum: 1 for the front, 2 for the rear.
    spool,
    /// How hard the brakes hold a truck that stands with both pedals up, against an ordinary one.
    park,
    lock_low,
    sway_off,
    atrac,
    grade_hold,
});
numbers!(End {
    ifs,
    m,
    i,
    base,
    spring,
    bump,
    rebound,
    up,
    down,
    stop,
    sway,
    shaft,
    blow,
    rest,
    brakes,
    /// The round housing in the middle of a live axle: there or not, metres right of the middle, radius, above the wheel centre.
    housing,
    house_x,
    house_r,
    house_up,
    /// Height at rest, m, above which the spring is a column of gas that gets stiffer as it is squeezed, or 0 for steel.
    gas,
});
numbers!(
    /// The two tyres of one axle.
    Tyre {
        r,
        /// Height of the wheel centre at rest.
        axle_y,
        wall,
        tyre_c,
        wheel_i,
        bristle,
        bristle_c,
        relax,
        /// Load it is made for, N. Grip and stiffness go with the load up to there; beyond it rubber holds a little less.
        bears,
        foot,
        od,
        /// Pressure against the one the driver chose.
        air,
        asphalt,
        /// What the tread is good at, against an ordinary tyre. `tread`: 0 when the data says nothing about it.
        tread,
        tread_dirt,
        tread_mud,
        tread_sand,
        tread_rock,
        tread_snow,
        tread_ice,
    }
);

/// Place on the bodywork, half width, and which way it faces there. A corner faces no way of its own.
#[derive(Clone, Copy, Debug, Default)]
pub struct BodyPoint {
    pub x: f64,
    pub z: f64,
    pub w: f64,
    pub nx: f64,
    pub nz: f64,
    /// Slices until it is looked at again, left and right. A point far above the ground can wait.
    pub wait: [i32; 2],
}

#[derive(Clone, Debug, Default)]
pub struct Spec {
    pub p: Whole,
    pub ends: [End; 2],
    pub tyres: [Tyre; 2],
    /// Engine speed and torque at full gas.
    pub torque: Vec<[f64; 2]>,
    pub gears: Vec<f64>,
    /// Each step of locking as a sum: 1 for the front axle, 2 for the rear.
    pub lockers: Vec<u8>,
    /// Where the tread feels the ground, metres from the wheel centre, and how high the tyre is there above its lowest point. Front, rear.
    pub touch: [Vec<f64>; 2],
    pub rim: [Vec<f64>; 2],
    pub body: Vec<Vec<BodyPoint>>,
}

/// Reads the list from front to back.
struct Reader<'a>(&'a [f64]);
impl Reader<'_> {
    fn next(&mut self) -> f64 {
        let v = self.0[0];
        self.0 = &self.0[1..];
        v
    }
    fn many<T>(&mut self, mut one: impl FnMut(&mut Self) -> T) -> Vec<T> {
        let n = self.next() as usize;
        (0..n).map(|_| one(self)).collect()
    }
    /// A struct made only of numbers.
    fn whole<T: Default>(&mut self) -> T {
        let mut out = T::default();
        let n = size_of::<T>() / 8;
        // SAFETY: only called for the `numbers!` structs of this file, which are `repr(C)` and hold nothing but f64
        unsafe { std::slice::from_raw_parts_mut(&raw mut out as *mut f64, n) }.copy_from_slice(&self.0[..n]);
        self.0 = &self.0[n..];
        out
    }
}

impl Spec {
    pub fn read(list: &[f64]) -> Self {
        let mut r = Reader(list);
        let p: Whole = r.whole();
        let ends = [r.whole(), r.whole()];
        let tyres: [Tyre; 2] = [r.whole(), r.whole()];
        let torque = r.many(|r| [r.next(), r.next()]);
        let gears = r.many(Reader::next);
        let lockers = r.many(|r| r.next() as u8);
        let touch = [r.many(Reader::next), r.many(Reader::next)];
        let body = r.many(|r| r.many(|r| BodyPoint { x: r.next(), z: r.next(), w: r.next(), nx: r.next(), nz: r.next(), wait: [0, 0] }));
        let rim = [0, 1].map(|a| touch[a].iter().map(|t| sqrt(tyres[a].r * tyres[a].r - t * t)).collect());
        Spec { p, ends, tyres, torque, gears, lockers, touch, rim, body }
    }

    /// Engine torque at full gas: straight lines between the points of the data.
    pub fn torque_at(&self, rpm: f64) -> f64 {
        if rpm <= self.torque[0][0] {
            return self.torque[0][1];
        }
        for w in self.torque.windows(2) {
            let ([a, x], [b, y]) = (w[0], w[1]);
            if rpm <= b {
                return x + (y - x) * (rpm - a) / (b - a);
            }
        }
        0.0
    }
}
impl Tyre {
    /// Vertical stiffness of a radial tyre from its size and pressure (Rhyne, 2005), N/m.
    pub fn stiffness(&self, psi: f64) -> f64 {
        (0.00028 * psi * 6.895 * sqrt(self.foot * self.od) + 3.45) * 9806.65
    }
}
impl End {
    /// Push of one spring when its side of the axle has moved up by `x` from rest, N. It never pulls.
    pub fn push(&self, x: f64) -> f64 {
        if self.gas > 0.0 {
            // Nitrogen squeezed too fast to give its heat away. `spring` times `rest` is what it carries at rest
            return self.spring * self.rest * pow(self.gas / (self.gas - x).max(0.12 * self.gas), 1.4);
        }
        (self.spring * (self.rest + x)).max(0.0)
    }
}
