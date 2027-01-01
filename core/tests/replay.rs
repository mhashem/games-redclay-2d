//! Plays back the drives that `tests/tape.test.ts` recorded in WebAssembly. The same code, built as an ordinary program for this
//! machine, has to give the same numbers to the last bit: that is what makes a drive repeat on every phone.
//! `npm run test:core` records and replays.
use redclay_core::web::{self, Ground, elsewhere};
use redclay_core::{loose::Loose, state::State, truck::Truck};
use std::cell::{Cell, RefCell};
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::{Mutex, MutexGuard};

/// The desk is shared, as it is in the browser, so one tape plays at a time.
static ONE: Mutex<()> = Mutex::new(());
fn alone() -> MutexGuard<'static, ()> {
    ONE.lock().unwrap_or_else(|e| e.into_inner())
}

thread_local! {
    /// What the surface of a test answered, in the order it was asked.
    static HEARD: RefCell<Reader> = RefCell::default();
    /// The questions so far, as one number.
    static ASKED: Cell<u32> = const { Cell::new(0) };
}

#[derive(Default)]
struct Reader {
    list: Vec<f64>,
    at: usize,
}
impl Reader {
    fn next(&mut self) -> f64 {
        self.at += 1;
        self.list[self.at - 1]
    }
    fn many(&mut self, n: usize) -> Vec<f64> {
        self.at += n;
        self.list[self.at - n..self.at].to_vec()
    }
}
fn same(a: f64, b: f64) -> bool {
    a.to_bits() == b.to_bits() || a.is_nan() && b.is_nan()
}
fn hear(question: &[f64]) {
    let mut all = [0.0; 8];
    all[..question.len()].copy_from_slice(question);
    ASKED.set(ASKED.get().wrapping_mul(31).wrapping_add(mark(&all)));
}
fn ask(_: u32, what: u32, s: f64, l: f64) -> f64 {
    hear(&[what as f64, s, l]);
    HEARD.with_borrow_mut(Reader::next)
}
fn bed(_: u32, s: f64) -> u32 {
    hear(&[20.0, s]);
    HEARD.with_borrow_mut(|h| {
        let some = h.next() as u32;
        if some != 0 {
            write_desk(&h.many(9));
        }
        some
    })
}
fn press(_: u32, s: f64, l: f64, half: f64, depth: f64, share: f64, slump: f64) {
    hear(&[21.0, s, l, half, depth, share, slump]);
}
fn write_desk(list: &[f64]) {
    unsafe { std::ptr::copy_nonoverlapping(list.as_ptr(), web::desk(), list.len()) };
}

/// The same sum as `mark` in tests/tape.test.ts.
fn mark(list: &[f64]) -> u32 {
    list.iter().flat_map(|v| [v.to_bits() as u32, (v.to_bits() >> 32) as u32]).fold(0x811c_9dc5, |h, w| (h ^ w).wrapping_mul(16_777_619))
}

/// A truck (0) or a set of stones (1), and where its numbers are.
struct Thing {
    kind: usize,
    of: usize,
    at: *mut f64,
    n: usize,
}
#[derive(Default)]
struct Player {
    /// Addresses in the browser, and what stands for them here.
    there: HashMap<u64, usize>,
    things: Vec<Thing>,
    calls: usize,
}
impl Player {
    fn here<T>(&self, address: f64) -> *mut T {
        if address == 0.0 { std::ptr::null_mut() } else { self.there[&(address as u64)] as *mut T }
    }
    fn play(name: &str) -> Self {
        let mut p = Player::default();
        let path = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("target/tapes").join(name).with_extension("tape");
        let bytes = std::fs::read(&path).unwrap_or_else(|_| panic!("no tape {name}: run `npm run test:core`, which records them first"));
        let mut r = Reader { list: bytes.chunks(8).map(|b| f64::from_le_bytes(b.try_into().unwrap())).collect(), at: 0 };
        elsewhere::listen(elsewhere::Ears { ask, bed, press });
        while r.at < r.list.len() {
            match r.next() as usize {
                1 => p.call(&mut r, name),
                2 => {
                    let n = r.next() as usize;
                    write_desk(&r.many(n));
                }
                3 => {
                    let (kind, of, i, v) = (r.next() as usize, r.next(), r.next() as usize, r.next());
                    let of = p.here::<u8>(of) as usize;
                    let t = p.things.iter().find(|t| t.kind == kind && t.of == of).expect("something unknown was changed");
                    assert!(i < t.n);
                    unsafe { *t.at.add(i) = v };
                }
                4 => {
                    let (g, n) = (r.next(), r.next() as usize);
                    let g = p.here::<Ground>(g);
                    let (line, props) = (r.many(n), r.many(n * web::props()));
                    unsafe { std::slice::from_raw_parts_mut(web::strip_line(g), n) }.copy_from_slice(&line);
                    let to = unsafe { std::slice::from_raw_parts_mut(web::strip_props(g), n * web::props()) };
                    to.iter_mut().zip(props).for_each(|(a, b)| *a = b as f32);
                }
                other => panic!("{name}: no such mark {other} at {}", r.at),
            }
        }
        assert!(p.calls > 100, "{name} is empty");
        p
    }
    fn call(&mut self, r: &mut Reader, name: &str) {
        let (which, n) = (r.next() as usize, r.next() as usize);
        let a = r.many(n);
        let (out, sum, asked, heard) = (r.next(), r.next() as u32, r.next() as u32, r.next() as usize);
        ASKED.set(0);
        HEARD.set(Reader { list: r.many(heard), at: 0 });
        self.calls += 1;
        let g = |i: usize| self.here::<Ground>(a[i]);
        let mut made = None;
        let mut new = None;
        // The same order as CALLS in tests/tape.test.ts
        let got = match which {
            0 => own(&mut made, web::strip_new(a[0] as usize, a[1] as usize)),
            1 => own(&mut made, web::host_new(a[0] as u32)),
            2 => {
                web::strip_layer(g(0));
                None
            }
            3 => {
                web::strip_ford(g(0), a[1], a[2]);
                None
            }
            4 => Some(web::strip_print(g(0), a[1])),
            5 => {
                web::strip_press(g(0), a[1], a[2], a[3], a[4]);
                None
            }
            6 => {
                web::strip_heal(g(0));
                None
            }
            7 => {
                let o = web::loose_new(a[0] as usize, a[1] as u32);
                new = Some(Thing { kind: 1, of: o as usize, at: web::loose_things(o) as *mut f64, n: a[0] as usize * web::thing_size() });
                own(&mut made, o)
            }
            8 => {
                web::loose_reset(self.here(a[0]), g(1));
                None
            }
            9 => {
                web::loose_wake(self.here(a[0]), a[1]);
                None
            }
            10 => {
                web::loose_step(self.here(a[0]), g(1));
                None
            }
            11 => {
                let t = web::truck_new(a[0] as usize, g(1), a[2], a[3], a[4]);
                new = Some(Thing { kind: 0, of: t as usize, at: web::truck_state(t) as *mut f64, n: size_of::<State>() / 8 });
                own(&mut made, t)
            }
            12 => {
                web::truck_place(self.here(a[0]), g(1), a[2], a[3]);
                None
            }
            13 => {
                web::truck_step(self.here(a[0]), g(1), self.here(a[2]), a[3], a[4], a[5] as u32, a[6], a[7], a[8], a[9] as u32, a[10]);
                None
            }
            14 => Some(web::truck_mu(self.here(a[0]), g(1), a[2], a[3])),
            15 => Some(web::soil_rigid(a[0], a[1], a[2])),
            16 => {
                web::soil_sink(a[0], a[1], a[2], a[3], a[4], a[5]);
                None
            }
            17 => Some(web::soil_drag(a[0], a[1], a[2])),
            18 => Some(web::soil_push(a[0], a[1], a[2], a[3], a[4], a[5], a[6])),
            22 => Some(web::strip_version(g(0)) as f64),
            23 => Some(web::ground_ask(g(0), a[1] as u32, a[2])),
            other => panic!("{name}: a call this player does not know: {other}"),
        };
        if let Some(made) = made {
            self.there.insert(out as u64, made);
        }
        self.things.extend(new);
        if let Some(got) = got {
            assert!(same(got, out), "{name}, call {} ({which}): {got:?} here, {out:?} in the browser", self.calls);
        }
        let sees = if which == 16 {
            mark(unsafe { std::slice::from_raw_parts(web::desk().add(16), 4) })
        } else {
            self.things.iter().fold(0u32, |s, t| s.wrapping_mul(31).wrapping_add(mark(unsafe { std::slice::from_raw_parts(t.at, t.n) })))
        };
        assert_eq!(sees, sum, "{name}: call {} ({which}) leaves other numbers here than in the browser", self.calls);
        assert_eq!(ASKED.get(), asked, "{name}, call {} ({which}): asks other questions about the ground than in the browser", self.calls);
        HEARD.with_borrow(|h| assert_eq!(h.at, h.list.len(), "{name}, call {}: fewer questions about the ground than in the browser", self.calls));
    }
    /// Gives everything back.
    fn end(self) {
        let mut grounds: Vec<usize> = self.there.into_values().collect();
        for t in &self.things {
            grounds.retain(|g| *g != t.of);
            if t.kind == 1 { web::loose_free(t.of as *mut Loose) } else { web::truck_free(t.of as *mut Truck) }
        }
        grounds.into_iter().for_each(|g| web::ground_free(g as *mut Ground));
    }
}
/// A call that makes something: its address differs from the one in the browser.
fn own<T>(made: &mut Option<usize>, at: *mut T) -> Option<f64> {
    *made = Some(at as usize);
    None
}

macro_rules! tapes {
    ($($test:ident: $name:literal),* $(,)?) => {
        $(#[test]
        fn $test() {
            let _one = alone();
            Player::play($name).end();
        })*
    };
}
tapes!(
    the_trail_with_ridge: "trail-ridge",
    the_desert_with_atlas: "desert-atlas",
    the_frozen_pass_with_the_cage: "snow-clashcage",
    the_canyon_with_clash: "canyon-clash",
    the_race_with_clay: "race-clay",
    the_trail_with_mesa: "trail-mesa",
    the_trail_with_the_crawler: "trail-rockspider",
    the_race_with_the_rally_car: "race-gravelfox",
    the_desert_with_the_buggy: "desert-sandhopper",
    the_trail_with_the_farm_buggy: "trail-ranchhand",
    the_canyon_with_the_monster_truck: "canyon-bigrumble",
    the_desert_with_the_baja_truck: "desert-dustchaser",
    the_frozen_pass_with_the_forward_cab_truck: "snow-irongoat",
    the_wide_trail: "wide-trail-ridge",
    the_wide_race: "wide-race-clay",
    everything_that_can_go_wrong: "mishaps",
    a_slide_on_the_roof: "roof",
    the_soils: "soils",
);

#[test]
fn in_reverse_too_braking_a_spinning_wheel_never_adds_push_of_its_own() {
    // The truck backs up with one side on ice. For one single slice it has no such brakes
    let _one = alone();
    let p = Player::play("ice");
    let t = unsafe { &*(p.things[0].of as *const Truck) };
    let push = |brakes: f64| {
        let mut t = t.clone();
        t.sp.p.atrac = brakes;
        t.power(1.0 / 240.0);
        -t.drive.iter().sum::<f64>() // backwards counts as plus
    };
    let (with, without) = (push(1.0), push(0.0));
    p.end();
    assert!(without > 500.0, "{without}");
    assert!(with < without - 50.0, "{with} with brakes, {without} without");
}

#[test]
fn the_names_go_along_with_the_numbers() {
    let _one = alone();
    for (which, first) in ["s y vs ", "d v t w ", "om spin ", "mass sprung ", "ifs m i "].into_iter().enumerate() {
        let n = web::names(which as u32);
        assert!(unsafe { std::slice::from_raw_parts(web::desk() as *const u8, n) }.starts_with(first.as_bytes()));
    }
}

#[test]
fn a_number_without_direction_has_no_sign_as_in_javascript() {
    use redclay_core::math::sign;
    assert_eq!([sign(-3.0), sign(-0.0), sign(0.0), sign(2.0)], [-1.0, 0.0, 0.0, 1.0]);
}

#[test]
fn news_beyond_what_one_step_can_hold_is_dropped_and_harms_nothing() {
    use redclay_core::state::{EVENTS, Event};
    let mut st = State::default();
    for i in 0..EVENTS + 5 {
        st.tell(Event::Hit, i as f64, 0.0);
    }
    assert_eq!(st.waiting, EVENTS as f64);
    assert_eq!(st.events[EVENTS - 1], [Event::Hit as u8 as f64, EVENTS as f64 - 1.0, 0.0]);
}
