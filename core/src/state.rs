//! What the game can see and change while it drives: plain numbers in a fixed order. The names go along, so the
//! TypeScript side looks places up by name and never counts them itself.

/// A struct of numbers that knows the names of its fields.
macro_rules! numbers {
    ($(#[$doc:meta])* $name:ident { $($(#[$note:meta])* $field:ident),* $(,)? }) => {
        $(#[$doc])* #[repr(C)] #[derive(Clone, Copy, Debug, Default)]
        pub struct $name { $($(#[$note])* pub $field: f64),* }
        impl $name { pub const NAMES: &'static str = concat!($(stringify!($field), " "),*); }
    };
}
pub(crate) use numbers;

numbers!(
    /// The frame, the drivetrain and the switches.
    Frame {
        s,
        y,
        vs,
        vy,
        pitch,
        roll,
        wp,
        wr,
        /// Place across the road, and speed of an unwanted slide.
        line,
        slide,
        /// Speed along the truck, m/s.
        v,
        /// 0: 2H, 1: 4H, 2: 4L. `next_range` is -1 when none is asked for.
        range,
        low,
        next_range,
        changing,
        /// Speed of the gearbox's output side as the engine sees it, rad/s.
        shaft,
        gear,
        dir,
        shift,
        since_shift,
        blip,
        ask,
        manual,
        eng,
        rpm,
        boost,
        oil,
        gas,
        stop,
        ped,
        load,
        tc,
        /// What road and brakes held against the driven wheels in the last slice and the one before, Nm.
        road,
        road_was,
        /// Twist wound up in the locked transfer case, front against rear, Nm per wheel.
        wind,
        /// Steps of axle locking in use, the centre lock of a full-time truck, the front sway bar let go, tyre pressure.
        locks,
        centre_lock,
        bar_open,
        psi,
        /// Whether axles wear and break.
        wear,
        stopping,
        /// The driver backs up and means it: the brake is still held well after the truck stood, and gas brakes now.
        backing,
        cc,
        cv,
        ca,
        /// For the picture and the sound.
        slip,
        scrape,
        belly,
        down,
        air,
        /// How deep the lowest point of the hull is in the water, m. The tyres have their own `water`.
        wading,
        hurt,
        /// The game itself is flat: left and right wheels meet the same ground, so nothing leans or rolls over sideways. Nose and tail can
        /// still go right over. The tests of the specification drive the same truck with this off, on ground that differs from side to side.
        planar,
        /// Ratio of a belt drive just now, or 0.
        belt,
    }
);
numbers!(Axle { d, v, t, w });
numbers!(Wheel {
    om,
    spin,
    z,
    load,
    slip,
    on,
    /// How far the tyre is squashed, m.
    pen,
    s,
    y,
    l,
    /// How far the tread has sheared soft soil, m.
    shear,
    /// How far soft soil gives way before this tyre. It meets the road that much lower, instead of a wall of soil at the front of its own rut.
    settle,
    /// Depth of the rut under it, wetness, on rock, in water.
    sunk,
    wet,
    rock,
    water,
    drive,
    /// Slope of the ground along the road where the tyre touches.
    slope,
});

/// Events of one step that the game can hear about. More than this never happen at once.
pub const EVENTS: usize = 16;

#[repr(C)]
#[derive(Clone, Copy, Debug, Default)]
pub struct State {
    pub f: Frame,
    /// Front and rear axle under load: smoothed twist and blow, the gauge, the worst so far, health, snapped or not.
    pub twist: [f64; 2],
    pub blow: [f64; 2],
    pub strain: [f64; 2],
    pub peak: [f64; 2],
    pub health: [f64; 2],
    pub broken: [f64; 2],
    pub axles: [Axle; 2],
    pub wheels: [Wheel; 4],
    /// How many events wait, then each one's kind and two numbers.
    pub waiting: f64,
    pub events: [[f64; 3]; EVENTS],
}

/// Kinds of events, in the order the TypeScript side knows them.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Event {
    Up,
    Down,
    Range,
    Refuse,
    Splash,
    Hit,
    Land,
    Break,
    Rolled,
}
impl State {
    pub fn tell(&mut self, what: Event, a: f64, b: f64) {
        let i = self.waiting as usize;
        if i < EVENTS {
            self.events[i] = [what as u8 as f64, a, b];
            self.waiting += 1.0;
        }
    }
}
