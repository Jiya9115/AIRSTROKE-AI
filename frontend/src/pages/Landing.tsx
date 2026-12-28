import { motion } from 'framer-motion';
import { ArrowRight, Box, Hand, Layers, Presentation, Shapes, Sparkles } from 'lucide-react';
import { Link } from 'react-router-dom';

const FEATURES = [
  [Hand, 'Two-hand tracking', '21 landmarks per hand, smoothed, with configurable gestures.'],
  [Layers, 'Layered studio', 'Seven brushes, shapes, text, images, and export to PNG, JPG, SVG or PDF.'],
  [Shapes, 'Smart shapes', 'Rough circles, boxes, triangles and arrows become clean geometry.'],
  [Sparkles, 'AI assist', 'Sketch recognition on your computer, plus free community image generation.'],
  [Box, '3D workspace', 'Grab, spin and scale objects with your hands.'],
  [Presentation, 'Presentation mode', 'Swipe through slides, point and annotate from a distance.'],
] as const;

const STACK = ['Python', 'FastAPI', 'MediaPipe', 'OpenCV', 'WebSockets', 'React', 'TypeScript', 'Three.js', 'SQLite'];

export default function Landing() {
  return (
    <div className="h-full overflow-auto">
      <div className="grid-bg">
        <nav className="mx-auto flex max-w-6xl items-center justify-between p-5">
          <span className="flex items-center gap-3 font-semibold tracking-wide"><img src="/favicon.svg" alt="" className="h-9 w-9" />AIRSTROKE AI</span>
          <Link to="/studio" className="btn">Open studio</Link>
        </nav>
        <header className="mx-auto grid max-w-6xl items-center gap-10 px-5 py-16 lg:grid-cols-2">
          <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }}>
            <p className="label mb-4">Gesture interaction studio</p>
            <h1 className="text-4xl font-semibold leading-tight sm:text-5xl">Your Hands. Your Creativity.<br /><span className="bg-linear-to-r from-blue to-violet bg-clip-text text-transparent">Your Interface.</span></h1>
            <p className="mt-5 max-w-lg text-lg text-soft">Draw in the air, move 3D objects and run a slideshow using only a webcam. Video is processed on your own computer.</p>
            <div className="mt-8 flex gap-3">
              <Link to="/studio" className="btn btn-primary px-6 py-3 text-base">Get Started <ArrowRight size={18} /></Link>
              <Link to="/gestures" className="btn px-6 py-3 text-base">See the gestures</Link>
            </div>
          </motion.div>
          <div className="glass p-3" aria-label="Animated preview of an air drawing turning into a shape">
            <svg viewBox="0 0 480 320" className="w-full rounded-xl bg-ink">
              <defs><linearGradient id="ink" x1="0" x2="1"><stop stopColor="#3b82f6" /><stop offset="1" stopColor="#8b5cf6" /></linearGradient></defs>
              <motion.path d="M50 220C90 90 150 80 180 170S270 280 310 150S400 60 430 120" fill="none" stroke="url(#ink)" strokeWidth="8" strokeLinecap="round"
                initial={{ pathLength: 0 }} animate={{ pathLength: [0, 1, 1] }} transition={{ duration: 4, repeat: Infinity, times: [0, 0.75, 1] }} />
              <motion.circle cx="370" cy="230" r="42" fill="none" stroke="#22d3ee" strokeWidth="5"
                initial={{ opacity: 0 }} animate={{ opacity: [0, 0, 1], scale: [0.8, 0.8, 1] }} transition={{ duration: 4, repeat: Infinity, times: [0, 0.7, 0.85] }} />
              <text x="22" y="34" fill="#93a0bd" fontSize="13">☝ Draw   ✌ Move   ✊ Pause</text>
            </svg>
          </div>
        </header>
      </div>
      <section className="mx-auto grid max-w-6xl gap-4 px-5 py-12 sm:grid-cols-2 lg:grid-cols-3">
        {FEATURES.map(([Icon, title, body], i) => (
          <motion.article key={title} initial={{ opacity: 0, y: 12 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: i * 0.05 }} className="panel p-5">
            <Icon className="mb-3 text-blue" size={24} />
            <h2 className="font-semibold">{title}</h2>
            <p className="mt-1 text-sm text-soft">{body}</p>
          </motion.article>
        ))}
      </section>
      <section className="mx-auto max-w-6xl px-5 pb-16">
        <h2 className="mb-2 text-xl font-semibold">How it works</h2>
        <p className="mb-4 max-w-2xl text-sm text-soft">1. Start the camera. 2. Small frames go to the Python engine on this computer. 3. MediaPipe finds your hands and gestures drive the studio. The mouse works everywhere too.</p>
        <div className="flex flex-wrap gap-2">{STACK.map((t) => <span key={t} className="rounded-full border border-line px-3 py-1 text-sm text-soft">{t}</span>)}</div>
      </section>
    </div>
  );
}
