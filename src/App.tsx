import GlobeScene from './components/GlobeScene';

export default function App() {
  return (
    <main className="relative w-full h-screen overflow-hidden bg-black">
      <GlobeScene />
      
      {/* Subtle overlay for cinematic feel */}
      <div className="absolute inset-0 pointer-events-none bg-radial-[circle_at_center] from-transparent via-transparent to-black/40" />
      
      {/* Optional: Minimal branding or UI elements if needed, but user asked for just background */}
    </main>
  );
}
