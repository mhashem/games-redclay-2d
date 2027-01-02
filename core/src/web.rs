//! What the browser calls. Lists cross over in one shared buffer (`desk`); objects stay here and are named by their address.
//!
//! SAFETY, for all of this file: WebAssembly runs on one thread here, and `src/sim/core.ts` is the only caller. It passes back only
//! addresses that it got from a `*_new` below and has not given to the matching `*_free` yet.
#![allow(clippy::not_unsafe_ptr_arg_deref)] // every address in here is one that this file gave out, see above
use crate::ground::{Layer, PROPS, Strip, Surface};
use crate::loose::{Loose, THING, Thing};
use crate::soil::{self, Bed, Print, Soil};
use crate::spec::{End, Spec, Tyre, Whole};
use crate::state::{Axle, Frame, State, Wheel};
use crate::truck::{Input, SPLASHES, Truck};

/// A surface that lives in JavaScript: the pads and slopes of the tests, and the wide courses of the specification.
pub struct Host(u32);

#[cfg(target_arch = "wasm32")]
#[link(wasm_import_module = "host")]
unsafe extern "C" {
    /// 0 height, 1 rock, 2 wet, 3 grip, 4 cold, 5 loose (NaN: unknown), 6 soft, 7 natural slope, 8 print, 9 water, 10 pad (NaN: none).
    fn ask(id: u32, what: u32, s: f64, l: f64) -> f64;
    /// Puts a bed on the desk, or answers 0.
    fn bed(id: u32, s: f64) -> u32;
    fn press(id: u32, s: f64, l: f64, half: f64, depth: f64, share: f64, slump: f64);
}
/// Outside a browser somebody else answers for such a surface: the tests, which play back what one said.
#[cfg(not(target_arch = "wasm32"))]
pub mod elsewhere {
    use std::cell::Cell;
    #[derive(Clone, Copy)]
    pub struct Ears {
        pub ask: fn(u32, u32, f64, f64) -> f64,
        pub bed: fn(u32, f64) -> u32,
        pub press: fn(u32, f64, f64, f64, f64, f64, f64),
    }
    thread_local! { static EARS: Cell<Option<Ears>> = const { Cell::new(None) }; }
    pub fn listen(ears: Ears) {
        EARS.set(Some(ears));
    }
    fn ears() -> Ears {
        EARS.get().expect("nobody answers for this surface")
    }
    pub(super) unsafe fn ask(id: u32, what: u32, s: f64, l: f64) -> f64 {
        (ears().ask)(id, what, s, l)
    }
    pub(super) unsafe fn bed(id: u32, s: f64) -> u32 {
        (ears().bed)(id, s)
    }
    pub(super) unsafe fn press(id: u32, s: f64, l: f64, half: f64, depth: f64, share: f64, slump: f64) {
        (ears().press)(id, s, l, half, depth, share, slump)
    }
}
#[cfg(not(target_arch = "wasm32"))]
use elsewhere::{ask, bed, press};

impl Host {
    fn ask(&self, what: u32, s: f64, l: f64) -> f64 {
        unsafe { ask(self.0, what, s, l) }
    }
    fn maybe(&self, what: u32, s: f64, l: f64) -> Option<f64> {
        Some(self.ask(what, s, l)).filter(|v| !v.is_nan())
    }
}
impl Surface for Host {
    fn height(&mut self, s: f64, l: f64) -> f64 {
        self.ask(0, s, l)
    }
    fn rock(&mut self, s: f64, l: f64) -> f64 {
        self.ask(1, s, l)
    }
    fn wet(&mut self, s: f64) -> f64 {
        self.ask(2, s, 0.0)
    }
    fn grip(&mut self, s: f64) -> f64 {
        self.ask(3, s, 0.0)
    }
    fn cold(&mut self, s: f64) -> f64 {
        self.ask(4, s, 0.0)
    }
    fn loose(&mut self, s: f64) -> Option<f64> {
        self.maybe(5, s, 0.0)
    }
    fn soft(&mut self, s: f64) -> f64 {
        self.ask(6, s, 0.0)
    }
    fn natural(&mut self, s: f64, l: f64) -> f64 {
        self.ask(7, s, l)
    }
    fn print(&mut self, s: f64, l: f64) -> f64 {
        self.ask(8, s, l)
    }
    fn water(&mut self, s: f64) -> f64 {
        self.ask(9, s, 0.0)
    }
    fn pad(&mut self, s: f64, l: f64) -> Option<f64> {
        self.maybe(10, s, l)
    }
    fn bed(&mut self, s: f64) -> Option<Bed> {
        (unsafe { bed(self.0, s) } != 0).then(|| unsafe { *(desk() as *const Bed) })
    }
    fn press(&mut self, s: f64, l: f64, half: f64, depth: f64, share: f64, slump: f64) {
        unsafe { press(self.0, s, l, half, depth, share, slump) }
    }
}

pub enum Ground {
    Strip(Strip),
    Host(Host),
}
/// Runs the same code on either kind of ground, compiled apart so the game's own pays nothing for the other.
macro_rules! on {
    ($ground:expr, $g:ident => $what:expr) => {
        match unsafe { &mut *$ground } {
            Ground::Strip($g) => $what,
            Ground::Host($g) => $what,
        }
    };
}

/// Numbers that fit on the desk.
const DESK: usize = 4096;
static mut SPACE: [f64; DESK] = [0.0; DESK];

#[unsafe(no_mangle)]
pub extern "C" fn desk() -> *mut f64 {
    &raw mut SPACE as *mut f64
}
fn list(n: usize) -> &'static [f64] {
    assert!(n <= DESK);
    unsafe { std::slice::from_raw_parts(desk(), n) }
}
fn give<T>(v: T) -> *mut T {
    Box::into_raw(Box::new(v))
}

// ---------- Names of the numbers, so nobody counts them by hand ----------

/// Writes a text to the desk and returns its length in bytes.
#[unsafe(no_mangle)]
pub extern "C" fn names(which: u32) -> usize {
    let t = [Frame::NAMES, Axle::NAMES, Wheel::NAMES, Whole::NAMES, End::NAMES, Tyre::NAMES][which as usize];
    unsafe { std::ptr::copy_nonoverlapping(t.as_ptr(), desk() as *mut u8, t.len()) };
    t.len()
}

// ---------- Ground ----------

#[unsafe(no_mangle)]
pub extern "C" fn strip_new(samples: usize, cells: usize) -> *mut Ground {
    give(Ground::Strip(Strip::new(samples, cells)))
}
#[unsafe(no_mangle)]
pub extern "C" fn host_new(id: u32) -> *mut Ground {
    give(Ground::Host(Host(id)))
}
#[unsafe(no_mangle)]
pub extern "C" fn ground_free(g: *mut Ground) {
    drop(unsafe { Box::from_raw(g) });
}
/// Only the game's own ground is ever handed to these.
fn strip(g: *mut Ground) -> &'static mut Strip {
    let Ground::Strip(s) = (unsafe { &mut *g }) else { unreachable!() };
    s
}
#[unsafe(no_mangle)]
pub extern "C" fn strip_line(g: *mut Ground) -> *mut f64 {
    strip(g).line.as_mut_ptr()
}
#[unsafe(no_mangle)]
pub extern "C" fn strip_props(g: *mut Ground) -> *mut f32 {
    strip(g).props.as_mut_ptr()
}
#[unsafe(no_mangle)]
pub extern "C" fn props() -> usize {
    PROPS
}
/// A layer of soft ground from the desk: the soil and its depth.
#[unsafe(no_mangle)]
pub extern "C" fn strip_layer(g: *mut Ground) {
    let (earth, d) = (unsafe { *(desk() as *const Soil) }, list(8)[7]);
    strip(g).layers.push(Layer { soil: earth, depth: d });
}
#[unsafe(no_mangle)]
pub extern "C" fn strip_ford(g: *mut Ground, s: f64, level: f64) {
    strip(g).fords.push([s, level]);
}
#[unsafe(no_mangle)]
pub extern "C" fn strip_print(g: *mut Ground, s: f64) -> f64 {
    strip(g).rut(s)
}
#[unsafe(no_mangle)]
pub extern "C" fn strip_press(g: *mut Ground, s: f64, depth: f64, share: f64, slump: f64) {
    strip(g).press(s, 0.0, 0.0, depth, share, slump);
}
#[unsafe(no_mangle)]
pub extern "C" fn strip_heal(g: *mut Ground) {
    strip(g).heal();
}
#[unsafe(no_mangle)]
pub extern "C" fn strip_version(g: *mut Ground) -> u32 {
    strip(g).version
}

/// What a tyre meets at a place, by the numbers of `ask` above; 10 and 11: depth of the soft layer and how much of the track it covers.
/// For the tests, which compare it with what is drawn.
#[unsafe(no_mangle)]
pub extern "C" fn ground_ask(g: *mut Ground, what: u32, s: f64) -> f64 {
    on!(g, g => match what {
        0 => g.height(s, 0.0),
        1 => g.rock(s, 0.0),
        2 => g.wet(s),
        3 => g.grip(s),
        4 => g.cold(s),
        5 => g.loose(s).unwrap_or(f64::NAN),
        6 => g.soft(s),
        7 => g.natural(s, 0.0),
        8 => g.print(s, 0.0),
        9 => g.water(s),
        10 => g.bed(s).map_or(0.0, |b| b.depth),
        _ => g.bed(s).map_or(0.0, |b| b.share),
    })
}

// ---------- Loose stones and branches ----------

/// `n` things from the desk: radius, length, mass, s, l, turn.
#[unsafe(no_mangle)]
pub extern "C" fn loose_new(n: usize, flat: u32) -> *mut Loose {
    let things = list(n * 6).chunks(6).map(|q| Thing { r: q[0], len: q[1], mass: q[2], s: q[3], home: q[3], l: q[4], turn: q[5], ..Thing::default() }).collect();
    give(Loose::new(things, flat != 0))
}
#[unsafe(no_mangle)]
pub extern "C" fn loose_free(o: *mut Loose) {
    drop(unsafe { Box::from_raw(o) });
}
#[unsafe(no_mangle)]
pub extern "C" fn loose_things(o: *mut Loose) -> *mut Thing {
    unsafe { &mut *o }.things.as_mut_ptr()
}
#[unsafe(no_mangle)]
pub extern "C" fn thing_size() -> usize {
    THING
}
#[unsafe(no_mangle)]
pub extern "C" fn loose_reset(o: *mut Loose, g: *mut Ground) {
    let o = unsafe { &mut *o };
    on!(g, g => o.reset(g));
}
#[unsafe(no_mangle)]
pub extern "C" fn loose_wake(o: *mut Loose, s: f64) {
    unsafe { &mut *o }.wake(s);
}
#[unsafe(no_mangle)]
pub extern "C" fn loose_step(o: *mut Loose, g: *mut Ground) {
    let o = unsafe { &mut *o };
    on!(g, g => o.step(g));
}

// ---------- The truck ----------

/// A truck from the `n` numbers of its data on the desk.
#[unsafe(no_mangle)]
pub extern "C" fn truck_new(n: usize, g: *mut Ground, s: f64, range: f64, psi: f64) -> *mut Truck {
    let sp = Spec::read(list(n));
    on!(g, g => give(Truck::new(sp, g, s, range, psi)))
}
#[unsafe(no_mangle)]
pub extern "C" fn truck_free(t: *mut Truck) {
    drop(unsafe { Box::from_raw(t) });
}
#[unsafe(no_mangle)]
pub extern "C" fn truck_state(t: *mut Truck) -> *mut State {
    unsafe { &raw mut (*t).st }
}
#[unsafe(no_mangle)]
pub extern "C" fn truck_place(t: *mut Truck, g: *mut Ground, s: f64, line: f64) {
    let t = unsafe { &mut *t };
    on!(g, g => t.place(g, s, line));
}
/// The speed at which water begins to splash, m/s. It never changes, so it has no place in the state.
#[unsafe(no_mangle)]
pub extern "C" fn splashes() -> f64 {
    SPLASHES
}
/// `line` is NaN when `steer` counts. `loose` may be null.
#[allow(clippy::too_many_arguments)]
#[unsafe(no_mangle)]
pub extern "C" fn truck_step(t: *mut Truck, g: *mut Ground, loose: *mut Loose, gas: f64, brake: f64, hand: u32, line: f64, steer: f64, locks: f64, manual: u32, crawl: f64) {
    let (t, loose) = unsafe { (&mut *t, loose.as_mut()) };
    let inp = Input { gas, brake, hand: hand != 0, line: Some(line).filter(|l| !l.is_nan()), steer, locks, manual: manual != 0, crawl };
    on!(g, g => t.step(&inp, g, loose));
}

/// The grip a tyre finds at a place, before it is spread over the slip.
#[unsafe(no_mangle)]
pub extern "C" fn truck_mu(t: *mut Truck, g: *mut Ground, s: f64, l: f64) -> f64 {
    let t = unsafe { &*t };
    on!(g, g => t.mu(g, s, l))
}

// ---------- The formulas of the soil, for the tests ----------

fn earth() -> &'static Soil {
    unsafe { &*(desk() as *const Soil) }
}
#[unsafe(no_mangle)]
pub extern "C" fn soil_rigid(b: f64, d: f64, n: f64) -> f64 {
    soil::rigid(earth(), b, d, n)
}
/// Puts rest, depth, length and carried on the desk, after the soil.
#[unsafe(no_mangle)]
pub extern "C" fn soil_sink(b: f64, r: f64, p: f64, n: f64, slip: f64, depth: f64) {
    let u = soil::sink(earth(), Print { b, r, p }, n, slip, depth);
    for (i, v) in [u.rest, u.depth, u.length, u.carried].into_iter().enumerate() {
        unsafe { *desk().add(16 + i) = v };
    }
}
#[unsafe(no_mangle)]
pub extern "C" fn soil_drag(b: f64, from: f64, to: f64) -> f64 {
    soil::drag(earth(), b, from, to)
}
#[unsafe(no_mangle)]
pub extern "C" fn soil_push(b: f64, r: f64, p: f64, n: f64, length: f64, carried: f64, j: f64) -> f64 {
    soil::push(earth(), Print { b, r, p }, n, &soil::Sink { rest: 0.0, depth: 0.0, length, carried }, j)
}
