//! The 4x4 as a machine. SI units, no graphics.
//!
//!  Frame     one body with a place along the road (s), a height (y), pitch (nose up +) and roll (right side up +)
//!  Axles     each heaves (d) along the frame's own up direction and tilts (t, right side up +). For independent
//!            wheels the same two numbers describe both wheels, because their I is m * base^2: moving one leaves the other alone
//!  Tyres     feel the ground along two strips; the tread is bristles that bend, then slide
//!  Drive     engine and turbo > torque converter > gearbox > transfer case > axle differentials
//!
//!  Local axes: f forward, u the frame's up; "0" is up before roll. Tyres hold the truck across the road, so all
//!  forces across the road cancel out and only s and y have speed, unless the whole truck slides sideways.
use crate::ground::Surface;
use crate::loose::Loose;
use crate::math::*;
use crate::soil::{self, Print};
use crate::spec::{End, Spec, Tyre, Whole};
use crate::state::{Axle, Event, State, Wheel};
use std::f64::consts::PI;

pub const G: f64 = 9.81;
/// One step of the game, and the slices the physics cuts it into.
pub const STEP: f64 = 1.0 / 120.0;
pub const SLICES: usize = 2;
pub const LINE_MAX: f64 = 1.2;

// Bodywork against the ground: the specification's starting values, which held up. In wet mud the body slides more easily.
const BODY_SPRING: f64 = 400000.0;
const BODY_DAMP: f64 = 12000.0;
const BODY_RUB: f64 = 0.3;
const BODY_RUB_WET: f64 = 0.2;
/// What is above the belt line, this far above the frame's balance point, does not slide like a belly: glass, pillars, mirrors and a rack dig in.
/// Both are our own estimates: a roof that comes down at 70 km/h is to stop within some 25 m.
const BELT: f64 = 0.25;
const ROOF_RUB: f64 = 0.8;
/// The truck has rolled over once its roof has carried it this long, s. A glance of the roof on the way round is none. Our own estimate.
const ROLLED: f64 = 0.3;
/// It lies on its roof within 60 degrees of flat on its back, as the ground lies: this is the cosine. Beyond that it stands on nose or tail. Our own estimate.
const ON_ITS_BACK: f64 = -0.5;
/// The walls of a hole in mud, sand or snow slide in until they stand at about 30 degrees.
const SLUMP: f64 = 0.6;
/// Pressure in the side walls of a tyre, psi, and one psi in Pa.
const WALL_PSI: f64 = 4.0;
const PSI: f64 = 6895.0;
/// A tyre or the hull this deep in the water is held back in full, m. Our own estimate: half of it is the 15 cm where the drag used to start, which was our choice too.
const WADE: f64 = 0.3;
/// Slower than this, m/s, nothing splashes. The picture asks for it, see `splashes` in web.rs. Our own estimate.
pub const SPLASHES: f64 = 3.0;

/// Rolling back faster than this, m/s, gas brakes first. Slower than that it drives off forwards at once.
const ROLLS_BACK: f64 = 0.6;
/// A brake that stopped the truck is held this long before it turns into reverse, and again before that counts as meant, s.
const MEANT: f64 = 0.4;

#[derive(Clone, Copy, Debug)]
pub struct Input {
    /// Right pedal and left pedal, 0 to 1. The brake selects reverse at a standstill and is then the gas.
    pub gas: f64,
    pub brake: f64,
    pub hand: bool,
    /// Wanted place across the road (m), or a push to one side (-1 to 1).
    pub line: Option<f64>,
    pub steer: f64,
    /// Steps of locking, 0 = open.
    pub locks: f64,
    pub manual: bool,
    /// Pace that crawl control holds, m/s, or 0.
    pub crawl: f64,
}

/// The ground's grip under one tyre.
struct Skin {
    mu: f64,
    /// Part of the grip that is left when the tyre spins fast, the part that goes, and the slip it goes over, m/s.
    keep: f64,
    fade: f64,
    over: f64,
    tread: f64,
    roll: f64,
    wet: f64,
    soft: f64,
    loose: f64,
    rock: f64,
    water: bool,
    pad: bool,
    cold: bool,
}

/// Forces on the frame along the truck and up, and their twist in pitch and roll.
#[derive(Default)]
struct Push {
    f: f64,
    up: f64,
    tp: f64,
    tr: f64,
    /// Whether the truck lies on its roof, and does not only lean on it while it stands on nose or tail.
    roof: bool,
}

#[derive(Clone)]
pub struct Truck {
    pub st: State,
    pub sp: Spec,
    /// Slope of the ground across the road under each axle, shared by its two tyres (from the slice before).
    shelf: [f64; 2],
    /// How deep each tyre is in the water, m.
    dip: [f64; 4],
    /// How much the water holds the truck back, 0 to 1.
    hold: f64,
    /// How long the roof has carried it since the wheels last did, s.
    roof: f64,
    /// How long this press of the brake has been held in reverse since the truck stood, s.
    reversing: f64,
    pub drive: [f64; 4],
    g5: Vec<f64>,
    pad_gas: f64,
    pad_brake: f64,
    hand: bool,
}

/// An angle within half a turn either way, so a truck that rolled right over and landed on its wheels counts as upright.
fn half_turn(a: f64) -> f64 {
    if a > PI {
        a - 2.0 * PI
    } else if a < -PI {
        a + 2.0 * PI
    } else {
        a
    }
}

impl Truck {
    pub fn new(sp: Spec, g: &mut impl Surface, s: f64, range: f64, psi: f64) -> Self {
        let g5 = vec![0.0; sp.touch[0].len()];
        let mut t = Truck {
            st: State::default(),
            sp,
            shelf: [0.0; 2],
            dip: [0.0; 4],
            hold: 0.0,
            roof: 0.0,
            reversing: 0.0,
            drive: [0.0; 4],
            g5,
            pad_gas: 0.0,
            pad_brake: 0.0,
            hand: false,
        };
        let f = &mut t.st.f;
        (f.range, f.next_range, f.psi, f.tc, f.down) = (range, -1.0, psi, 1.0, 4.0);
        t.st.health = [1.0; 2];
        t.place(g, s, 0.0);
        t
    }

    /// Stand the truck on the highest ground under its wheels, at rest.
    pub fn place(&mut self, g: &mut impl Surface, s: f64, line: f64) {
        let p = &self.sp.p;
        let mut y = f64::NEG_INFINITY;
        for (x, o) in [p.lf_s, -p.lr_s].into_iter().zip(&self.sp.tyres) {
            for e in [-1.0, 1.0] {
                y = y.max(g.height(s + x, line + e * p.track) + o.r - o.axle_y);
            }
        }
        for b in self.sp.body.iter_mut().flatten() {
            b.wait = [0, 0];
        }
        let f = &mut self.st.f;
        (f.s, f.line, f.y) = (s, line, y + p.cg_s + 0.03);
        (f.vs, f.vy, f.pitch, f.roll, f.wp, f.wr, f.slide, f.v) = (0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0);
        (f.gas, f.stop, f.ped, f.eng, f.rpm, f.gear, f.dir) = (0.0, 0.0, 0.0, p.idle * PI / 30.0, p.idle, 1.0, 1.0);
        (f.shift, f.since_shift, f.boost, f.oil, f.changing, f.next_range) = (0.0, 9.0, 0.0, 85.0, 0.0, -1.0);
        (f.cc, f.ca, f.cv, f.scrape, f.belly, f.air, f.hurt, f.slip, f.backing) = (0.0, 0.0, f64::NAN, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0);
        (f.wind, f.road, f.road_was, f.wading, self.hold, self.roof, self.reversing) = (0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0);
        f.belt = if p.belt > 0.0 { self.sp.gears[0] } else { 0.0 };
        let y = f.y;
        self.st.axles = [Axle::default(); 2];
        // Each on its axle already: the picture may look before the first slice does
        self.st.wheels = std::array::from_fn(|i| {
            let (x, o) = if i < 2 { (p.lf_s, &self.sp.tyres[0]) } else { (-p.lr_s, &self.sp.tyres[1]) };
            Wheel { s: s + x, y: y + o.axle_y - p.cg_s, ..Wheel::default() }
        });
        (self.st.twist, self.st.blow, self.st.strain, self.st.peak) = ([0.0; 2], [0.0; 2], [0.0; 2], [0.0; 2]);
    }

    // ---------- One step of 1/120 s ----------

    pub fn step<S: Surface>(&mut self, inp: &Input, g: &mut S, mut loose: Option<&mut Loose>) {
        let dt = STEP;
        let gears = self.sp.gears.len() as f64;
        let p = &self.sp.p;
        let st = &mut self.st;
        if st.f.changing > 0.0 {
            st.f.changing -= dt;
            if st.f.changing <= 0.0 {
                let f = &mut st.f;
                let was = f.low;
                if f.next_range >= 0.0 {
                    f.range = f.next_range;
                }
                f.next_range = -1.0;
                f.low = flag(f.range == 2.0);
                if was != f.low {
                    f.gear = clamp(f.gear + if yes(f.low) { 1.0 } else { -1.0 }, 1.0, gears);
                    f.since_shift = 0.0;
                }
                st.tell(Event::Range, 0.0, 0.0);
            }
        }
        // Lockers work in steps: the first step of the truck's own list, then the next
        let f = &mut st.f;
        let speed = f.v.abs();
        let low = yes(f.low);
        let can = low || !yes(p.lock_low) && f.range == 1.0 && speed < 9.0;
        f.locks = if can { inp.locks.min(self.sp.lockers.len() as f64) } else { 0.0 };
        f.centre_lock = flag(p.centre > 0.0 && (low || inp.locks > 0.0));
        f.bar_open = flag(yes(p.sway_off) && low && speed < 8.5);
        f.manual = flag(inp.manual);

        let (mut gas, mut brake) = (inp.gas, inp.brake);
        if inp.crawl > 0.0 && low && gas <= 0.0 && brake <= 0.0 {
            (gas, brake) = st.crawl(inp.crawl, dt);
        } else {
            (f.cc, f.ca, f.cv) = (0.0, 0.0, f64::NAN);
        }
        (self.pad_gas, self.pad_brake, self.hand) = (gas, brake, inp.hand);
        let f = &mut st.f;
        f.gas += clamp(gas - f.gas, -6.0 * dt, 3.4 * dt);
        f.stop += clamp(brake - f.stop, -9.0 * dt, 5.0 * dt);
        // Holding the brake at a standstill selects reverse. A brake that was pressed to stop the truck must first have held it for a moment,
        // and on a hill it goes on holding until it is pressed anew: on a steep drop it must not turn into gas backwards
        if inp.brake <= 0.0 {
            f.stopping = 0.0;
        } else if speed >= 0.5 && f.dir > 0.0 {
            f.stopping = MEANT;
        } else if f.pitch.abs() < 0.12 {
            f.stopping = (f.stopping - dt).max(0.0);
        }
        if inp.brake > 0.0 && inp.gas < 0.1 && speed < 0.5 && !yes(f.stopping) {
            f.dir = -1.0;
        } else if gas > 0.0 && f.v > -ROLLS_BACK || inp.brake < 0.1 && f.v > 0.5 {
            f.dir = 1.0;
        }
        self.reversing = if inp.brake > 0.0 && f.dir < 0.0 && f.v <= 0.0 { self.reversing + dt } else { 0.0 };

        // The line across the road: at most 0.5 m/s, and never more than half the rolling speed
        let most = (0.5 * speed).min(0.5) * dt;
        let to = match inp.line {
            Some(l) => clamp(clamp(l, -LINE_MAX, LINE_MAX) - f.line, -most, most),
            None => clamp(inp.steer, -1.0, 1.0) * most,
        };
        f.line = if to > 0.0 { f.line.max((f.line + to).min(LINE_MAX)) } else { f.line.min((f.line + to).max(-LINE_MAX)) };

        for _ in 0..SLICES {
            self.slice(dt / SLICES as f64, to / dt, g, loose.as_deref_mut());
        }

        self.wade(g);
        let st = &mut self.st;
        st.f.backing = flag(self.reversing >= MEANT && st.f.v <= -ROLLS_BACK);
        if st.f.down == 0.0 {
            st.f.air += dt;
        } else {
            if st.f.air > 0.22 {
                st.tell(Event::Land, st.f.air, 0.0);
            }
            st.f.air = 0.0;
        }
    }

    /// Water acts on what is in it: the tyres, and the hull from its lowest point up. The first part to go in makes the splash.
    fn wade<S: Surface>(&mut self, g: &mut S) {
        let f = self.st.f;
        let (cp, sp, cr, sr) = (cos(f.pitch), sin(f.pitch), cos(f.roll), sin(f.roll));
        let (mut low, mut ahead) = (f64::INFINITY, 0.0);
        let level = g.water(f.s);
        if level > f64::NEG_INFINITY {
            for b in self.sp.body.iter().flatten() {
                let z = cr * b.z - (b.w * sr).abs();
                let y = f.y + sp * b.x + cp * z;
                if y < low {
                    (low, ahead) = (y, cp * b.x - sp * z);
                }
            }
        }
        let hull = (level - low).max(0.0);
        // How fast the lowest part goes down, m/s
        let mut into = if hull > 0.0 { -(f.vy + f.wp * ahead) } else { 0.0 };
        for (i, o) in self.st.wheels.iter().enumerate().filter(|(_, o)| yes(o.water)) {
            into = into.max(-(f.vy + f.wp * (o.s - f.s) + cp * self.st.axles[i / 2].v));
        }
        let held = |deep: f64| (deep / WADE).min(1.0);
        let was = self.hold;
        self.hold = held(hull).max(self.dip.iter().map(|&d| held(d)).sum::<f64>() / 4.0);
        self.st.f.wading = hull;
        if self.hold > 0.0 && was == 0.0 && hypot(f.vs, f.vy) > SPLASHES {
            self.st.tell(Event::Splash, into.max(0.0), 0.0);
        }
    }

    // ---------- Engine to wheels: fills self.drive ----------

    pub fn power(&mut self, dt: f64) {
        let p = &self.sp.p;
        let gears = &self.sp.gears;
        let heavy = self.sp.tyres.map(|o| o.wheel_i);
        let w = &self.st.wheels;
        let broken = [yes(self.st.broken[0]), yes(self.st.broken[1])];
        let f = &mut self.st.f;
        let (planar, low, four, back, speed) = (yes(f.planar), yes(f.low), f.range > 0.0, f.dir < 0.0, f.v.abs());
        let belted = p.belt > 0.0;
        let ratio = (if back {
            -p.reverse
        } else if belted {
            f.belt
        } else {
            gears[f.gear as usize - 1]
        }) * (if low { p.low } else { 1.0 })
            * p.last;
        // A centre differential turns at the mean of its two outputs, weighted as it shares the torque, or power would come from nowhere
        let open = four && p.centre > 0.0 && !yes(f.centre_lock);
        let ft = if open { p.centre / 2.0 } else { 0.25 };
        // With front and rear locked together, a snapped axle is left out and the other one gets everything
        let only = if planar && four && !open && broken[0] != broken[1] { Some(usize::from(broken[0])) } else { None };
        let shaft = (match only {
            Some(a) => (w[a * 2].om + w[a * 2 + 1].om) / 2.0,
            None if four => (w[0].om + w[1].om) * ft + (w[2].om + w[3].om) * (0.5 - ft),
            None => (w[2].om + w[3].om) / 2.0,
        }) * ratio;
        f.shaft = shaft;
        let (asked, pedal) = if back { (f.stop, f.gas) } else { (f.gas, f.stop) };
        let mut gas = asked;
        f.since_shift += dt;
        f.ped += (asked - f.ped)
            * (dt
                * if asked > f.ped {
                    5.0
                } else if f.gear > 3.0 {
                    0.9
                } else {
                    1.6
                })
            .min(1.0);
        if f.shift > 0.0 {
            f.shift -= dt;
            gas = if yes(f.blip) { gas.max(0.35) } else { gas * p.shift_cut };
        }
        let slip = w.iter().filter(|o| yes(o.on)).fold(0.0, |m: f64, o| m.max(o.slip.abs()));
        f.tc = if !low && gas > 0.0 && slip > 1.8 { clamp(1.0 - (slip - 1.8) / 3.5, 0.22, 1.0) } else { 1.0 };
        gas *= f.tc;

        let rpm = f.eng * 30.0 / PI;
        let sr = clamp(shaft / f.eng.max(20.0), -1.0, 1.6);
        // The turbo wakes up early in an engine that turns slowly
        let wakes = 0.2 * p.redline.min(4500.0);
        let spool = if p.turbo > 0.0 { gas * clamp((rpm - wakes) / wakes, 0.0, 1.0) } else { 0.0 };
        f.boost += (spool - f.boost) * (dt * if spool > f.boost { 3.2 + rpm / 700.0 } else { 7.0 }).min(1.0);

        // Torque converter, or its clutch when it locks up
        let ee = f.eng * f.eng;
        let solid = yes(p.lockup) && !low && !back && f.gear > 1.0 && f.shift <= 0.0 && sr > 0.86 && shaft > 125.0 && !(asked > 0.92 && rpm < 2400.0);
        let pump = if solid {
            clamp(9.0 * (f.eng - shaft), -260.0, 560.0)
        } else if sr < 1.0 {
            p.stall * ee * (1.0 - pow(sr.max(0.0), 5.0))
        } else {
            -1.5 * f.eng * (sr - 1.0)
        };
        let mut turbine = if solid {
            pump
        } else if sr < 1.0 {
            pump * (1.95 - 1.12 * sr.max(0.0)).max(1.0)
        } else {
            pump.max(-140.0)
        };
        // A friction clutch instead: worked by the driver's assistant or, in a belt drive, by weights that fly out. It lets the engine idle, bites
        // as the engine speeds up, and stays closed while the wheels turn the engine. It never gives more than it takes
        let clutch = p.clutch > 0.0;
        let grip = if clutch { p.clutch * sq(clamp((rpm.max(shaft * 30.0 / PI) - p.bite) / (p.grab - p.bite), 0.0, 1.0)) } else { 0.0 };
        // Friction in the gears takes a tenth of the power that passes, whichever way it goes: it weakens the push and helps to hold back
        let work = |torque: f64, at: f64| lerp(0.9, 1.0 / 0.9, clamp(-at * sign(torque) / 5.0, 0.0, 1.0));
        if (planar || ratio.abs() > 60.0 || clutch) && !solid && f.changing <= 0.0 {
            // Low gears make the converter so stiff that its push would flip to and fro from slice to slice, by thousands of Nm that no real shaft feels.
            // (The four-wheel trucks of the specification were tuned without this and none gears down further than 52 to 1.)
            // So find the push that fits the shaft speed at the end of this slice, where the shaft is turned by the push less what the road holds back
            let eng = f.eng;
            let push = |x: f64| {
                if clutch {
                    grip * clamp((1.0 - x) / 0.04, -1.0, 1.0)
                } else if x < 1.0 {
                    let on = x.max(0.0);
                    p.stall * ee * (1.0 - pow(on, 5.0)) * (1.95 - 1.12 * on).max(1.0)
                } else {
                    (-1.5 * eng * (x - 1.0)).max(-140.0)
                }
            };
            let turned = match only {
                Some(a) => 2.0 * heavy[a],
                None if four => 2.0 * (heavy[0] + heavy[1]),
                None => 2.0 * heavy[1],
            };
            let turns = ratio * dt / turned;
            let held = (f.road + f.road_was) / 2.0;
            let (mut lo, mut hi) = if clutch { (-grip, grip) } else { (-140.0, 1.95 * p.stall * ee) };
            for _ in 0..18 {
                let t = (lo + hi) / 2.0;
                let at = shaft + turns * (t * ratio * work(t, shaft) - held);
                if push(clamp(at / eng.max(20.0), -1.0, 1.6)) > t {
                    lo = t;
                } else {
                    hi = t;
                }
            }
            turbine = (lo + hi) / 2.0;
        } else if clutch {
            turbine = 0.0;
        }
        let pump = if clutch { turbine } else { pump };
        f.oil = (f.oil + ((pump * (f.eng - shaft)).max(0.0) / (9000.0 * p.cool) - (f.oil - 85.0) * (0.010 + 0.0012 * speed)) * dt).min(150.0);
        let hot = 1.0 - 0.6 * clamp((f.oil - 130.0) / 12.0, 0.0, 1.0);
        let held = if p.launch < 1.0 && !low && !back && f.gear < 5.0 { lerp(p.launch, 1.0, clamp(speed / 22.0, 0.0, 1.0)) } else { 1.0 };
        let mut te = held * hot * self.sp.torque_at(rpm) * (1.0 - p.turbo * (1.0 - (f.boost / gas.max(0.05)).min(1.0))) * gas * clamp((p.redline + 150.0 - rpm) / 150.0, 0.0, 1.0)
            - p.engine_drag * (12.0 + 0.011 * rpm) * (1.0 - gas);
        if rpm < p.idle {
            te += 1.2 * (p.idle - rpm);
        }
        f.eng = clamp(f.eng + (te - pump) / p.engine_i * dt, 60.0, (p.redline + 500.0) * PI / 30.0);
        f.rpm = rpm;
        f.load = gas;
        let out = if f.changing > 0.0 { 0.0 } else { turbine * ratio * work(turbine, shaft) };

        if belted {
            // Weights and spring pull the belt to the ratio that keeps the engine at the speed that fits the pedal. Backing up it stays low
            let after = shaft / f.belt * 30.0 / PI;
            let want = if back { gears[0] } else { clamp(lerp(p.belt_slow, p.belt_fast, f.ped) / after.max(1.0), p.belt, gears[0]) };
            f.belt += (want - f.belt) * 6.0 * dt;
            f.ask = 0.0;
        } else if !back && f.shift <= 0.0 && f.changing <= 0.0 {
            self.choose(shaft * 30.0 / PI, asked, pedal, slip);
        } else if back {
            f.ask = 0.0;
        }

        // Transfer case
        let p = &self.sp.p;
        let w = &self.st.wheels;
        let f = &mut self.st.f;
        let d = &mut self.drive;
        if four {
            let diff = ((w[0].om + w[1].om) - (w[2].om + w[3].om)) / 2.0;
            let mean = (heavy[0] + heavy[1]) / 2.0;
            let tie;
            if let Some(a) = only {
                f.wind = 0.0;
                tie = if a == 1 { out * 0.25 } else { -out * 0.25 };
            } else if open || !planar {
                // as specified
                f.wind = 0.0;
                let max = if open { 80.0 + 0.33 * out.abs() } else { 2600.0 + 0.4 * p.mass };
                tie = clamp(diff * 65.0 * mean, -max, max) / 2.0;
            } else {
                // the game: chain and shafts of steel, which twist a little, so front and rear turn as one however the load is shared
                f.wind += diff * 2000.0 * mean * dt;
                tie = f.wind + diff * 45.0 * mean;
            }
            let (front, rear) = (out * ft - tie, out * (0.5 - ft) + tie);
            *d = [front, front, rear, rear];
        } else {
            f.wind = 0.0;
            *d = [0.0, 0.0, out / 2.0, out / 2.0];
        }
        // Axle differentials: locked, open, or open with a braked spinning wheel
        let which = p.spool as u8 | if yes(f.locks) { self.sp.lockers[f.locks as usize - 1] } else { 0 };
        for (a, &snapped) in broken.iter().enumerate() {
            let (i, j) = (a * 2, a * 2 + 1);
            let (one, two) = (w[i].om, w[j].om);
            let diff = one - two;
            let r = self.sp.tyres[a].r;
            let over = diff.abs() * r;
            let locked = which & (1 << a) != 0;
            let most = if locked { 1.5 * p.mass * r / 0.42 } else { 140.0 };
            let t = clamp(diff * if locked { 80.0 * heavy[a] } else { 14.0 }, -most, most);
            let nip =
                if !locked && yes(p.atrac) && low && asked > 0.0 && over > 1.3 { clamp((over - 1.3) * 900.0, 0.0, if a == 1 { 1500.0 } else { 1000.0 }) * sign(diff) } else { 0.0 };
            // the faster wheel is braked, its partner gets 80% of that
            let left = one.abs() > two.abs();
            d[i] -= t + if left { nip } else { 0.8 * nip };
            d[j] += t + if left { 0.8 * nip } else { nip };
            if snapped {
                (d[i], d[j]) = (0.0, 0.0);
            }
        }
    }

    fn choose(&mut self, sh: f64, asked: f64, pedal: f64, slip: f64) {
        let p = &self.sp.p;
        let gears = &self.sp.gears;
        let f = &self.st.f;
        let (gear, count) = (f.gear as usize, gears.len());
        let lower = if gear > 1 { sh * gears[gear - 2] / gears[gear - 1] } else { f64::INFINITY };
        let ask = f.ask;
        let mut to = gear;
        if yes(f.manual) {
            if ask > 0.0 && gear < count {
                to = gear + 1;
            } else if ask < 0.0 && gear > 1 {
                if lower < p.redline - 150.0 {
                    to = gear - 1;
                } else {
                    self.st.tell(Event::Refuse, 0.0, 0.0);
                }
            } else if gear > 1 && sh < 620.0 {
                to = gear - 1;
            }
        } else if f.since_shift > 0.35 + if p.clutch > 0.0 { p.shift_time } else { 0.0 } {
            let hold = if yes(p.grade_hold) && yes(f.low) && asked < 0.05 && f.pitch < -0.06 { 2300.0 } else { 0.0 };
            let up = 1650.0 + (p.redline - 2100.0) * pow((0.7 * asked).max(f.ped), 1.25) + if pedal > 0.1 { 900.0 } else { 0.0 } + hold;
            // While a clutch is open a hill takes speed; who has little to spare keeps the gear
            let lost = if p.clutch > 0.0 { G * sin(f.pitch).max(0.0) * p.shift_time } else { 0.0 };
            if gear < count && sh > up && slip < 3.0 && f.down > 1.0 && f.v >= 2.0 * lost {
                to = gear + 1;
            } else if gear > 1 && lower < up * 0.78 {
                to = gear - 1;
                // Whoever works a clutch goes straight to the gear that fits, or the engine dies on the way down
                while p.clutch > 0.0 && to > 1 && sh * gears[to - 2] / gears[gear - 1] < up * 0.78 {
                    to -= 1;
                }
            }
        }
        let f = &mut self.st.f;
        f.ask = 0.0;
        if to != gear {
            f.gear = to as f64;
            f.shift = p.shift_time;
            f.since_shift = 0.0;
            f.blip = flag(to < gear && yes(f.manual));
            self.st.tell(if to < gear { Event::Down } else { Event::Up }, 0.0, 0.0);
        }
    }

    // ---------- The ground's grip under one tyre ----------

    pub fn mu(&self, g: &mut impl Surface, s: f64, l: f64) -> f64 {
        self.skin(1, g, s, l).mu
    }
    /// For a tyre of axle `a`.
    fn skin(&self, a: usize, g: &mut impl Surface, s: f64, l: f64) -> Skin {
        let p: &Tyre = &self.sp.tyres[a];
        let psi = self.st.f.psi * p.air;
        let low = (35.0 / psi - 1.0).max(0.0);
        if let Some(mu) = g.pad(s, l) {
            return Skin {
                mu: mu * p.asphalt,
                keep: 0.84,
                fade: 0.16,
                over: 3.5,
                tread: 1.0,
                roll: 0.013 + 0.007 * low,
                wet: 0.0,
                soft: 0.0,
                loose: 0.0,
                rock: 0.0,
                water: false,
                pad: true,
                cold: false,
            };
        }
        let soft = clamp(1.0 - psi / 35.0, -0.2, 0.85);
        let level = g.water(s);
        let water = level > f64::NEG_INFINITY && g.height(s, l) < level;
        let rock = g.rock(s, l);
        let wet = if water { 0.0 } else { g.wet(s) };
        let grip = if yes(rock) { 1.0 } else { g.grip(s) };
        let cold = g.cold(s);
        let tread = if !yes(p.tread) || water {
            1.0
        } else {
            let own = if cold > 1.0 {
                p.tread_ice
            } else if cold > 0.0 {
                p.tread_snow
            } else {
                lerp(p.tread_dirt, p.tread_mud, wet)
            };
            lerp(own, p.tread_rock, rock)
        };
        // Packed snow and ice, as measured: braked on snow 0.35, spinning 0.20; on ice 0.09 and 0.07
        if yes(self.st.f.planar) && !yes(rock) && !water && cold > 0.0 {
            let ice = cold > 1.0;
            return Skin {
                mu: (if ice { 0.09 } else { 0.35 }) * tread * (1.0 + 0.18 * soft),
                keep: if ice { 0.78 } else { 0.57 },
                fade: if ice { 0.22 } else { 0.43 },
                over: 1.5,
                tread,
                roll: (if ice { 0.015 } else { 0.03 }) + 0.008 * low,
                wet,
                soft: g.soft(s),
                loose: g.loose(s).unwrap_or(0.0),
                rock,
                water,
                pad: false,
                cold: true,
            };
        }
        Skin {
            mu: (if water { 0.60 } else { lerp(lerp(0.80, 0.45, wet), 0.88, rock) }) * grip * tread * (1.0 + 0.18 * soft),
            keep: 0.84,
            fade: 0.16,
            over: 3.5,
            tread,
            roll: (if water { 0.024 } else { lerp(0.024, 0.05, wet) }) + 0.008 * low,
            wet,
            soft: if yes(rock) { 0.0 } else { g.soft(s) },
            loose: if yes(rock) { 0.0 } else { g.loose(s).unwrap_or(1.0 - grip) },
            rock,
            water,
            pad: false,
            cold: cold > 0.0,
        }
    }

    // ---------- One slice of 1/240 s: all forces, then new speeds, then new places ----------

    #[allow(clippy::too_many_lines)]
    fn slice<S: Surface>(&mut self, dt: f64, side: f64, ground: &mut S, mut loose: Option<&mut Loose>) {
        self.power(dt);
        let p: Whole = self.sp.p;
        let planar = yes(self.st.f.planar);
        let f0 = self.st.f; // the frame as it was when this slice began
        let broken = self.st.broken.map(yes);
        let (cp, sp, cr, sr) = (cos(f0.pitch), sin(f0.pitch), cos(f0.roll), sin(f0.roll));
        let (wp, wr) = (f0.wp, f0.wr);
        let speed = f0.v.abs();
        let (gf, g0) = (-G * sp, -G * cp);
        let across = side + f0.slide;
        // Dampers and stops, frame and housings of a heavy truck are stronger
        let (most_pull, stout) = ((2.5 * p.sprung).max(9000.0), (p.mass / 3000.0).max(1.0));
        self.st.f.road_was = f0.road;
        let mut road = 0.0;
        // Sums: along the truck, up on the frame, across; twist in pitch and roll. m12, m22 build the pitch and forward equation
        let (mut ff, mut spring, mut cross, mut tp, mut tr) = (p.mass * gf, 0.0, 0.0, 0.0, 0.0);
        let (mut m12, mut m22) = (0.0, p.i_pitch);
        let (mut down, mut slip_max, mut push, mut hold, mut hung) = (0.0, 0.0f64, 0.0, 0.0, false);
        let (mut dv, mut dw, mut lifts, mut f0i) = ([0.0; 2], [0.0; 2], [0.0; 2], [0.0; 2]);

        for a in 0..2 {
            let ax = self.st.axles[a];
            let e: End = self.sp.ends[a];
            let tyre: Tyre = self.sp.tyres[a];
            let psi = f0.psi * tyre.air;
            let kz = tyre.stiffness(psi);
            let kb = tyre.bristle * (0.55 + 0.45 * clamp(psi / 35.0, 0.2, 1.1));
            let pressure = (psi + WALL_PSI) * PSI;
            let hw = 0.62 * tyre.foot / 2000.0;
            let xa = if a == 1 { -p.lr_s } else { p.lf_s };
            let live = !yes(e.ifs);
            let zc = tyre.axle_y - p.cg_s + ax.d;
            let sway = (if a == 0 && yes(f0.bar_open) { 0.0 } else { e.sway }) * ax.t / (2.0 * e.base);
            let lean = if live { f0.roll + ax.t } else { f0.roll };
            let (cl, sl) = (cos(lean), sin(lean));
            // Springs, dampers and stops
            let (mut lift, mut bend) = (0.0, 0.0);
            for k in [-1.0, 1.0] {
                let (x, v) = (ax.d + k * e.base * ax.t, ax.v + k * e.base * ax.w);
                let mut f = e.push(x) + (if v > 0.0 { e.bump * if x > 0.55 * e.up { 1.8 } else { 1.0 } } else { e.rebound }) * v;
                if x > e.up {
                    f += e.stop * (x - e.up) + 5000.0 * v.max(0.0);
                }
                if x < -e.down {
                    f += 0.6 * e.stop * (x + e.down) + 4.0 * e.stop * (x + e.down + 0.05).min(0.0) + 3000.0 * v;
                }
                // Whatever hangs at its lower stop is held for good: an axle never leaves the truck
                f = clamp(f, if x < -e.down { -200000.0 } else { -most_pull }, 70000.0) + k * sway;
                lift += f;
                bend += k * e.base * f;
            }
            // Tyres
            let lean2 = self.shelf[a];
            let shelf_sin = lean2 / sqrt(1.0 + lean2 * lean2);
            let (mut up_sum, mut turn, mut frame_roll, mut shelf_n, mut shelf_g) = (0.0, 0.0, 0.0, 0.0, 0.0);
            for k in 0..2 {
                let i = a * 2 + k;
                let mut o = self.st.wheels[i];
                let arm = if k == 1 { p.track } else { -p.track };
                let z = cr * zc + arm * if live { sl } else { sr + ax.t * cr };
                let dz = -sr * wr * zc + cr * ax.v + arm * if live { cl * (wr + ax.w) } else { cr * (wr + ax.w) - ax.t * sr * wr };
                o.s = f0.s + cp * xa - sp * z;
                o.y = f0.y + sp * xa + cp * z;
                o.l = f0.line + arm * cl;
                let vs = f0.vs - wp * (o.y - f0.y) - sp * dz;
                let vy = f0.vy + wp * (o.s - f0.s) + cp * dz;
                // Two strips of feelers. Where the ground really touches lies between them, where its slope matches the curve of the tyre
                let touch = &self.sp.touch[a];
                let rim = &self.sp.rim[a];
                let n = touch.len();
                let g5 = &mut self.g5;
                let junk = loose.as_deref().filter(|q| q.near(o.s));
                let (mut sum, mut at, mut deepest, mut on_junk) = (0.0, 0.0, 0.0, false);
                let (mut two, mut gap, mut lev) = ([0.0f64; 2], [f64::NEG_INFINITY; 2], [0.0; 2]);
                for (m, off) in [-hw, hw].into_iter().enumerate() {
                    let l = o.l + off * cl;
                    for j in 0..n {
                        let here = o.s + touch[j];
                        let mut g = ground.height(here, l);
                        if o.settle > 0.0 {
                            g -= (o.settle - ground.print(here, l)).max(0.0);
                        }
                        if let Some(q) = junk {
                            let h = q.top(here, l);
                            if h > g {
                                g = h;
                                let d = g + rim[j] * cl - o.y - off * sl;
                                if d > deepest {
                                    (deepest, on_junk) = (d, true);
                                }
                            }
                        }
                        g5[j] = g;
                    }
                    let (mut best, mut level) = (f64::NEG_INFINITY, 0.0);
                    for j in 0..n {
                        let d = g5[j] + rim[j] * cl - o.y - off * sl;
                        if d > best {
                            (best, level) = (d, g5[j]);
                        }
                        if d > 0.0 {
                            if d > deepest {
                                (deepest, on_junk) = (d, false);
                            }
                            let (lo, up) = (j.saturating_sub(1), (j + 1).min(n - 1));
                            let q = (g5[up] - g5[lo]) / (touch[up] - touch[lo]);
                            sum += d;
                            at += d * clamp(tyre.r * q / sqrt(1.0 + q * q), (touch[j] + touch[lo]) / 2.0, (touch[j] + touch[up]) / 2.0);
                        }
                    }
                    (gap[m], lev[m], two[m]) = (best, level, best.max(0.0));
                }
                let pen = (two[0] + two[1]) / 2.0;
                let hard = two[0].max(two[1]);
                let on = pen > 0.0;
                o.on = flag(on);
                o.pen = pen;
                let (mut load, mut fx, mut fs, mut fy) = (0.0, 0.0, 0.0, 0.0);
                let reach = tyre.r - pen;
                let mut srf = self.skin(a, ground, o.s, o.l);
                if on_junk && srf.keep < 0.8 {
                    // a bare stone in the snow
                    (srf.mu, srf.keep, srf.fade, srf.over) = (0.5, 0.84, 0.16, 3.5);
                }
                // The ground below may be flooded; the tyre is in the water only when it reaches down into it
                self.dip[i] = if srf.water { (ground.water(o.s) - (o.y - tyre.r * cl)).max(0.0) } else { 0.0 };
                (o.wet, o.rock, o.water) = (srf.wet, srf.rock, flag(self.dip[i] > 0.0));
                if on {
                    down += 1.0;
                    let c = clamp(at / sum / tyre.r, -0.84, 0.84);
                    let g1 = c / sqrt(1.0 - c * c);
                    o.slope = g1;
                    let most = if gap[0].min(gap[1]) > -0.07 { 1.9 } else { 0.35 };
                    let g2 = clamp((lev[1] - lev[0]) / (2.0 * hw * cl.max(0.3)), -most, most);
                    let ny = 1.0 / sqrt(1.0 + g1 * g1 + g2 * g2);
                    // A leaning tyre rolls onto its shoulder, so it touches square to the ground and not in the plane of the wheel
                    let vc = vy + reach * shelf_sin * if live { wr + ax.w } else { wr };
                    let vn = (vc - g1 * vs - g2 * across) * ny;
                    load = clamp(kz * pen * ny + (if hard > 0.8 * tyre.wall { 700000.0 * (hard - 0.8 * tyre.wall) } else { 0.0 }) - tyre.tyre_c * vn, 0.0, 20.0 * p.mass);
                    let n = load;
                    let tx = 1.0 / sqrt(1.0 + g1 * g1);
                    let ty = g1 * tx;
                    let vt = vs * tx + vc * ty;
                    let slip = o.om * tyre.r - vt;
                    o.slip = slip;
                    // Bristles bend with slip and are renewed as the tread rolls through the patch
                    let turns = (o.om * tyre.r).abs();
                    o.z += (slip - o.z * turns / tyre.relax) * dt;
                    fx = kb * clamp(n / tyre.bears, 0.15, 1.6) * o.z + tyre.bristle_c * slip * clamp(n / tyre.bears, 0.0, 1.0);
                    let mut mu = (srf.mu * (srf.keep + srf.fade * exp(-sq(slip / srf.over))) * (1.06 - 0.06 * n / tyre.bears)).max(0.4 * srf.mu);
                    // Deep mud, sand and fresh snow: the soil decides, see soil.rs
                    let soft = !srf.pad && !yes(srf.rock) && !srf.water && !on_junk;
                    let bed = if planar && n > 1.0 && soft { ground.bed(o.s) } else { None };
                    let share = bed.map_or(0.0, |b| b.share);
                    let tread = Print { b: tyre.foot / 1000.0, r: tyre.r, p: pressure };
                    let under = bed.map(|b| (b.soil, soil::sink(&b.soil, tread, n, slip / turns.max(vt.abs()).max(0.25), b.depth)));
                    if let Some((earth, u)) = &under {
                        o.shear = clamp(o.shear + (slip - o.shear * turns / u.length) * dt, -0.4, 0.4);
                        // Paddles bite in dry sand, which is neither wet nor cold
                        let bite = if yes(tyre.tread) && srf.wet == 0.0 && !srf.cold { tyre.tread_sand } else { srf.tread };
                        mu = lerp(mu, soil::push(earth, tread, n, u, o.shear) / n * bite, share);
                    } else {
                        o.shear = 0.0;
                    }
                    o.settle += (under.map_or(0.0, |(_, u)| u.rest * share) - o.settle) * (15.0 * dt).min(1.0);
                    // Grip already spent holding a side slope. The axle ties its two tyres, so the walls of a rut cancel out and only the shared slope counts
                    let spent = n * lean2.abs();
                    let lim = sqrt((sq(mu * n) - spent * spent).max(0.0));
                    push -= n * g2;
                    hold += mu * n;
                    shelf_n += n;
                    shelf_g += n * g2;
                    if fx.abs() > lim {
                        let q = lim / fx.abs();
                        fx *= q;
                        o.z = clamp(o.z * q, -0.08, 0.08);
                    }
                    slip_max = slip_max.max(slip.abs());
                    // Soft ground gives way, and a spinning tyre digs its own hole
                    let mut drag = 0.0;
                    o.sunk = 0.0;
                    if soft {
                        let wide = tyre.foot / 2000.0;
                        let q = pressure.min(n / (tyre.foot / 1000.0 * 0.22));
                        let give = lerp(1.0 / 4.5e7, 1.0 / 1.35e6, srf.wet.max(srf.soft)) + srf.loose * 6e-8;
                        let dig = slip.abs().min(5.0) * (0.0012 + 0.10 * srf.loose + 0.045 * srf.wet) * 0.6;
                        let want = (q * give + dig).min(0.012 + 0.28 * srf.loose + 0.27 * srf.wet);
                        let have = ground.print(o.s, o.l);
                        if share < 1.0 && want * (1.0 - share) > have + 0.0015 {
                            ground.press(o.s, o.l, wide, want * (1.0 - share), (11.0 * dt).min(1.0), 0.0);
                        }
                        drag = 0.95 * (want - 0.7 * have).max(0.0) * (1.0 - share);
                        o.sunk = have;
                        if let Some((earth, u)) = &under {
                            // Rolling presses the rut at once; spinning digs on, some 30 cm a second at most
                            if u.rest * share > have + 0.0015 {
                                ground.press(o.s, o.l, wide, u.rest * share, (11.0 * dt).min(1.0), SLUMP);
                            } else if u.depth * share > have + 0.003 {
                                ground.press(o.s, o.l, wide, u.depth * share, (0.3 * slip.abs().min(1.0) * dt / (u.depth * share - have)).min(1.0), SLUMP);
                            }
                            // What pressing the rut takes, counted from the depth another wheel left ahead, beyond what slides into this one.
                            // The wall of a hole the tyre dug itself holds back too, and only the greater of the two counts
                            let way = sign(vt);
                            let ahead = ground.print(o.s + way * (0.3 + u.rest / SLUMP).max(0.4), o.l);
                            let natural = ground.natural(o.s, o.l);
                            drag += share * (soil::drag(earth, tread.b, ahead, u.rest) / n - ((g1 - natural) * way).max(0.0)).max(0.0);
                        }
                    }
                    let ft = fx - (srf.roll + drag) * n * clamp(2.0 * vt, -1.0, 1.0);
                    // Friction across the road answers the ground's push, as far as the grip goes
                    let held = if spent > mu * n { mu * n / spent } else { 1.0 };
                    fs = -n * g1 * ny + ft * tx;
                    fy = n * ny * (1.0 + g2 * lean2 * held) + ft * ty;
                    if on_junk && let Some(q) = loose.as_deref_mut() {
                        q.push(o.s, o.l, -0.6 * fs, -0.6 * fy);
                    }
                } else {
                    (o.z, o.slip, o.sunk, o.shear) = (0.0, 0.0, 0.0, 0.0);
                    // a hop over soft ground must not lift the ground
                    if o.settle > 0.0 && ground.bed(o.s).is_none() {
                        o.settle = 0.0;
                    }
                }
                let drive = self.drive[i];
                (o.load, o.drive) = (load, drive);

                let along = fs * cp + fy * sp;
                let up = -fs * sp + fy * cp;
                up_sum += up;
                ff += along;
                tp -= along * z;
                let shift_across = if two[0] + two[1] > 0.0 { hw * (two[1] - two[0]) / (two[0] + two[1]) * cl } else { 0.0 };
                let camber = up * (reach * shelf_sin + shift_across);
                turn += up * arm * if live { cl } else { cr };
                if live {
                    turn += camber;
                } else {
                    frame_roll += camber - up * arm * ax.t * sr; // independent wheels sit at their own heights
                }

                // Wheel spin: what the engine gives, less what the road takes, then the brakes
                let gain = |om: f64| (drive - fx * tyre.r - if on { 0.0 } else { 0.4 * om }) / tyre.wheel_i * dt;
                o.om += gain(o.om);
                let mut br = (if f0.dir < 0.0 { f0.gas } else { f0.stop }) * e.brakes;
                if speed > 3.0 && on {
                    br *= clamp(1.0 - (1.0 - (o.om * tyre.r).abs() / speed - 0.07) / 0.09, 0.1, 1.0);
                }
                if self.hand && a == 1 {
                    br = br.max(3400.0 * p.park);
                }
                if self.pad_gas <= 0.0 && self.pad_brake <= 0.0 && speed < 0.4 {
                    br = br.max(700.0 * p.park);
                }
                let before = o.om - gain(o.om);
                let (lose, was) = (br / tyre.wheel_i * dt, o.om);
                o.om = if o.om.abs() <= lose { 0.0 } else { o.om - sign(o.om) * lose };
                o.spin += o.om * dt;
                if (a == 1 || f0.range != 0.0) && !(broken[a] && broken[0] != broken[1]) {
                    road += drive - (o.om - before) / dt * tyre.wheel_i;
                }
                tp += drive - (was - o.om) / dt * tyre.wheel_i; // turning effort lifts the nose, braking drops it
                self.st.wheels[i] = o;
            }
            let tyres_up = up_sum; // the housing's own weight on the ground is no blow to the shafts
            // The axle housing is the lowest part of a live axle. On a rock or a mud hump it carries weight, and the tyres lose it
            if yes(e.housing) {
                let zh = cr * zc + e.house_x * sl + e.house_up * cl;
                let out = e.house_x * cl - e.house_up * sl;
                let dz = -sr * wr * zc + cr * ax.v + out * (wr + ax.w);
                let (s, y, l) = (f0.s + cp * xa - sp * zh, f0.y + sp * xa + cp * zh, f0.line + e.house_x * cl);
                let (mut deep, mut at) = (0.0, 0.0);
                for q in [-0.7, 0.0, 0.7] {
                    let d = ground.height(s + q * e.house_r, l) - 0.15 * ground.wet(s) - (y - e.house_r * sqrt(1.0 - q * q));
                    if d > deep {
                        (deep, at) = (d, q);
                    }
                }
                if deep > 0.0 {
                    let (ny, nx) = (sqrt(1.0 - at * at), -at);
                    let vs = f0.vs - wp * (y - f0.y) - sp * dz;
                    let vy = f0.vy + wp * (s - f0.s) + cp * dz;
                    let (vn, vt) = (vs * nx + vy * ny, vs * ny - vy * nx);
                    let n = stout * clamp(BODY_SPRING * deep * ny - BODY_DAMP * vn, 0.0, 150000.0);
                    let rub = -lerp(BODY_RUB, BODY_RUB_WET, ground.wet(s)) * n * clamp(vt * 5.0, -1.0, 1.0);
                    let (fs, fy) = (n * nx + rub * ny, n * ny - rub * nx);
                    let (along, up) = (fs * cp + fy * sp, -fs * sp + fy * cp);
                    up_sum += up;
                    ff += along;
                    tp -= along * zh;
                    turn += up * out;
                    hung = true;
                    self.st.f.scrape = self.st.f.scrape.max(clamp(vt.abs() / 3.0, 0.0, 1.0));
                }
            }
            self.shelf[a] = if shelf_n > 0.0 { shelf_g / shelf_n } else { 0.0 };
            // Prop shaft: twists a live axle one way and the frame the other
            let d = [self.drive[a * 2], self.drive[a * 2 + 1]];
            if live {
                let t = clamp(0.8 * (d[0] + d[1]) / p.last, -4000.0, 4000.0);
                turn += t;
                frame_roll -= t;
            }

            let h = -cr * zc;
            let spin = e.m * (wp * wp * xa + 2.0 * wp * ax.v);
            m12 += e.m * h;
            m22 += e.m * h * h;
            ff += spin;
            tp += (e.m * gf + spin) * h;
            tr += frame_roll + bend;
            cross += up_sum;
            spring += lift;
            (lifts[a], f0i[a]) = (lift, up_sum);
            dv[a] = (up_sum * cr - lift) / e.m + g0 * cr - wp * wp * h;
            dw[a] = (turn - bend) / e.i;

            // How hard this axle works: twist in its shafts, and the blow coming up through its wheels
            let st = &mut self.st;
            let twist = d[0].abs().max(d[1].abs()) / e.shaft;
            let blow = (tyres_up * cr / e.blow).max(st.wheels[a * 2].load.max(st.wheels[a * 2 + 1].load) / (0.66 * e.blow));
            st.twist[a] += (twist - st.twist[a]) * (12.0 * dt).min(1.0);
            st.blow[a] += (blow - st.blow[a]) * (30.0 * dt).min(1.0);
            let strain = st.twist[a].max(st.blow[a]);
            let hit = st.blow[a] > st.twist[a];
            st.strain[a] = strain.max(st.strain[a] - 1.6 * dt);
            st.peak[a] = st.peak[a].max(strain);
            if yes(st.f.wear) && strain > 1.0 && !broken[a] {
                st.health[a] -= ((strain - 1.0) * (if hit { 7.0 } else { 1.1 }) + 0.05) * dt;
                if st.health[a] <= 0.0 {
                    (st.health[a], st.broken[a]) = (0.0, 1.0);
                    st.tell(Event::Break, a as f64, flag(hit));
                }
            }
        }

        // Bodywork on the ground
        let b = self.touch_body([cp, sp, cr, sr], dt, hung, ground);
        ff += b.f;
        tp += b.tp;
        tr += b.tr;
        if cp > 0.0 && down > 0.0 {
            self.roof = 0.0;
        } else if b.roof && self.roof < ROLLED {
            self.roof += dt;
            if self.roof >= ROLLED {
                self.st.tell(Event::Rolled, 0.0, 0.0);
            }
        }
        // Air and water
        let v = hypot(f0.vs, f0.vy);
        let air = 0.62 * p.cda * v + 260.0 * v.min(9.0) * self.hold;
        ff -= air * (f0.vs * cp + f0.vy * sp);

        // Everything together. Forward motion and pitch are solved as a pair, because the axles hang below the frame's balance point
        let ar = (cross + b.up) * sr / p.mass + g0 * sr;
        let au = (spring + b.up * cr) / p.sprung + g0 * cr;
        let a0 = au * cr + ar * sr;
        for a in 0..2 {
            let e = &self.sp.ends[a];
            let xa = if a == 1 { -p.lr_s } else { p.lf_s };
            let side1 = f0i[a] * sr + e.m * (g0 * sr - ar);
            let zc = self.sp.tyres[a].axle_y - p.cg_s + self.st.axles[a].d;
            tp += (lifts[a] * cr + side1 * sr) * xa;
            tr -= side1 * zc;
        }
        let det = p.mass * m22 - m12 * m12;
        let af = (ff * m22 - tp * m12) / det;
        let alpha = (tp * p.mass - ff * m12) / det;
        let rolling = self.hang(tr / p.i_roll, &mut dw, cr, hold);
        let State { f, axles, .. } = &mut self.st;
        f.road = road;
        f.vs += (af * cp - a0 * sp) * dt;
        f.vy += (af * sp + a0 * cp) * dt;
        f.wp += alpha * dt;
        f.wr += rolling * dt;
        f.s += f.vs * dt;
        f.y += f.vy * dt;
        f.pitch = half_turn(f.pitch + f.wp * dt);
        f.roll = half_turn(f.roll + f.wr * dt);
        for (a, q) in axles.iter_mut().enumerate() {
            let xa = if a == 1 { -p.lr_s } else { p.lf_s };
            q.v += (dv[a] - au - alpha * xa * cr) * dt;
            q.w += (dw[a] - rolling) * dt;
            q.d += q.v * dt;
        }
        // An axle at the end of its tilt takes the frame along
        for a in 0..2 {
            let (q, i) = (axles[a], self.sp.ends[a].i);
            let next = q.t + q.w * dt;
            if next.abs() > p.tilt && next * q.w > 0.0 {
                let kick = (q.w - (clamp(q.t, -p.tilt, p.tilt) - q.t) / dt) / (1.0 / i + 1.0 / p.i_roll);
                f.wr += kick / p.i_roll;
                for o in axles.iter_mut() {
                    o.w -= kick / p.i_roll;
                }
                axles[a].w -= kick / i;
            }
        }
        for q in axles.iter_mut() {
            q.t = clamp(q.t + q.w * dt, -p.tilt, p.tilt);
        }
        if planar {
            (f.roll, f.wr) = (0.0, 0.0);
            for q in axles.iter_mut() {
                (q.t, q.w) = (0.0, 0.0);
            }
        }

        // Too steep across the road for the grip: the whole truck slides downhill
        if yes(f.slide) || push.abs() > hold {
            let was = f.slide;
            let way = sign(if yes(was) { was } else { push });
            f.slide += (push - way * hold) / p.mass * dt;
            if yes(was) && was * f.slide <= 0.0 {
                f.slide = 0.0;
            }
            f.line += f.slide * dt;
        }
        f.v = f.vs * cos(f.pitch) + f.vy * sin(f.pitch);
        f.slip = slip_max;
        f.down = down;
    }

    /// Tyres hold their place across the road, so when the body leans its balance point swings sideways above them,
    /// and that swing has weight. Returns the frame's roll acceleration and corrects those of the axles.
    /// The sideways force it takes can never pass the grip; with the wheels in the air there is none.
    fn hang(&self, roll0: f64, tilt: &mut [f64; 2], cr: f64, hold: f64) -> f64 {
        let (p, ends) = (&self.sp.p, &self.sp.ends);
        let share = [p.lr / (p.lf + p.lr), p.lf / (p.lf + p.lr)];
        let (mut c, mut arm) = ([0.0; 2], 0.0);
        for a in 0..2 {
            let o = &self.sp.tyres[a];
            arm += share[a] * (p.cg_s - o.axle_y - self.st.axles[a].d) * cr;
            if yes(ends[a].ifs) {
                arm += share[a] * o.r * cr;
            } else {
                c[a] = share[a] * o.r * cr;
            }
        }
        let swing = arm * roll0 + c[0] * tilt[0] + c[1] * tilt[1];
        let give = arm * arm / p.i_roll + c[0] * c[0] / ends[0].i + c[1] * c[1] / ends[1].i;
        let force = clamp(p.sprung * swing / (1.0 + p.sprung * give), -hold, hold);
        tilt[0] -= c[0] / ends[0].i * force;
        tilt[1] -= c[1] / ends[1].i * force;
        roll0 - arm / p.i_roll * force
    }

    /// The body's outline against the ground, on both sides. Its force is shared by the points that touch.
    fn touch_body(&mut self, [cp, sp, cr, sr]: [f64; 4], dt: f64, mut touch: bool, g: &mut impl Surface) -> Push {
        let p = &self.sp.p;
        let feet = self.sp.tyres[0];
        let stout = (p.mass / 3000.0).max(1.0);
        let f = &mut self.st.f;
        let mut out = Push::default();
        let mut fast = 0.0f64;
        f.scrape *= 1.0 - 6.0 * dt;
        f.hurt = (f.hurt - dt).max(0.0);
        for strip in &mut self.sp.body {
            for (k, e) in [-1.0, 1.0].into_iter().enumerate() {
                if k == 1 && strip[0].w == 0.0 {
                    continue; // the middle has no two sides
                }
                let (mut sum, mut deep, mut x, mut z, mut s, mut l, mut w) = (0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0);
                let (mut bx, mut bz, mut edge, mut top) = (0.0, 0.0, 0.0, 0.0);
                for b in strip.iter_mut() {
                    if b.wait[k] > 0 {
                        b.wait[k] -= 1;
                        continue;
                    }
                    let bz0 = cr * b.z + e * b.w * sr;
                    let y = f.y + sp * b.x + cp * bz0;
                    let bs = f.s + cp * b.x - sp * bz0;
                    let bl = f.line + e * b.w * cr - (b.z + p.cg_s - feet.axle_y + feet.r) * sr;
                    let raw = g.height(bs, bl) - y;
                    let d = raw - 0.15 * g.wet(bs); // soft mud only holds a body up lower down
                    b.wait[k] = if raw > -0.1 { 0 } else { floor((-raw - 0.04) / 0.02).min(12.0) as i32 };
                    if d > 0.0 {
                        sum += d;
                        x += d * b.x;
                        z += d * bz0;
                        s += d * bs;
                        l += d * bl;
                        w += d * (-sr * b.z + e * b.w * cr);
                        deep = if d > deep { d } else { deep };
                        if b.z > BELT {
                            top += d;
                        }
                        if yes(b.nx) || yes(b.nz) {
                            bx -= d * b.nx;
                            bz -= d * b.nz;
                            edge += d;
                        }
                    }
                }
                if deep == 0.0 {
                    continue;
                }
                (x, z, s, l, w) = (x / sum, z / sum, s / sum, l / sum, w / sum);
                touch = true;
                // A corner is pushed square to the ground, a flat side is pushed square to itself: a log slides along a belly, it does not hook it
                let slope = clamp((g.height(s + 0.12, l) - g.height(s - 0.12, l)) / 0.24, -2.0, 2.0);
                let up1 = 1.0 / sqrt(1.0 + slope * slope);
                let part = edge / sum;
                let (mut nx, mut ny) = (-slope * up1 * (1.0 - part), up1 * (1.0 - part));
                if part > 0.0 {
                    let h = some(hypot(bx, bz));
                    let (fx, fz) = (bx / h, bz / h * cr);
                    let (wx, wy) = (fx * cp - fz * sp, fx * sp + fz * cp);
                    if wy > 0.2 {
                        nx += wx * part;
                        ny += wy * part;
                    } else {
                        nx -= slope * up1 * part;
                        ny += up1 * part;
                    }
                }
                let len = some(hypot(nx, ny));
                (nx, ny) = (nx / len, ny / len);
                let dz = f.wr * w;
                let (y, xs) = (sp * x + cp * z, cp * x - sp * z);
                let vs = f.vs - f.wp * y - sp * dz;
                let vy = f.vy + f.wp * xs + cp * dz;
                let (vn, vt) = (vs * nx + vy * ny, vs * ny - vy * nx);
                let n = stout * clamp(BODY_SPRING * deep * ny - BODY_DAMP * vn, 0.0, 150000.0);
                let (roof, slides) = (top / sum, clamp(vt * 5.0, -1.0, 1.0));
                let rub = -lerp(BODY_RUB, BODY_RUB_WET, g.wet(s)) * n * slides * (1.0 - roof);
                let (fs, fy) = (n * nx + rub * ny, n * ny - rub * nx);
                let (along, up) = (fs * cp + fy * sp, -fs * sp + fy * cp);
                out.f += along;
                out.up += up;
                out.tp += up * x - along * z;
                out.tr += up * w;
                if roof > 0.0 {
                    // A roof ploughs along its whole length, so what holds it back acts on the balance point, as water does. At the edge of the
                    // roof alone it would throw a truck with a short one back onto its wheels, and that one would drive on
                    let dig = -ROOF_RUB * n * slides * roof;
                    out.f += dig * (ny * cp - nx * sp);
                    out.up -= dig * (ny * sp + nx * cp);
                    out.roof |= cp * ny - sp * nx < ON_ITS_BACK;
                }
                fast = fast.max(-vn);
                f.scrape = f.scrape.max(clamp(vt.abs() / 3.0, 0.0, 1.0));
            }
        }
        f.belly = clamp(f.belly + if touch { 4.0 } else { -2.0 } * dt, 0.0, 1.0);
        if fast > 1.3 && !yes(f.hurt) {
            f.hurt = 0.5;
            self.st.tell(Event::Hit, fast, 0.0);
        }
        out
    }
}

/// A length to divide by: 1 instead of nothing.
fn some(v: f64) -> f64 {
    if yes(v) { v } else { 1.0 }
}

impl State {
    /// Holds a walking pace by itself. Aims at a gentle change of speed, not at the speed, or it surges on hills. Returns gas and brake.
    fn crawl(&mut self, want: f64, dt: f64) -> (f64, f64) {
        let strain = self.strain[0].max(self.strain[1]);
        let f = &mut self.f;
        let e = want - f.v;
        let now = if f.cv.is_nan() { 0.0 } else { (f.v - f.cv) / dt };
        f.cv = f.v;
        f.ca += (now - f.ca) * (dt * 5.0).min(1.0);
        let push = clamp(0.9 * e, -0.7, 0.45) - 0.9 * f.ca;
        let ease = clamp((1.05 - strain) * 4.0, 0.1, 1.0);
        f.cc = clamp(f.cc + push * dt * if e > 0.0 { 0.7 } else { 1.0 }, 0.0, 0.9) * if ease < 1.0 { 1.0 - 1.8 * dt } else { 1.0 };
        (clamp(f.cc + 0.16 * e - 0.12 * f.ca, 0.0, 0.9) * ease, clamp((-e - 0.15) * 1.1, 0.0, 0.7))
    }
}
