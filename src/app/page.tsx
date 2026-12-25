import { Navbar } from "@/components/home/Navbar";
import { HeroSection } from "@/components/home/HeroSection";
import { CoreIdeaSection } from "@/components/home/CoreIdeaSection";
import { FeaturesBento } from "@/components/home/FeaturesBento";
import { ArchitectureSection } from "@/components/home/ArchitectureSection";
import { HowItWorksSection } from "@/components/home/HowItWorksSection";
import { FooterCTA } from "@/components/home/FooterCTA";

export default function HomePage() {
  return (
    <div className="min-h-screen bg-canvas text-ink">
      <Navbar />
      <main>
        <HeroSection />
        <CoreIdeaSection />
        <FeaturesBento />
        <ArchitectureSection />
        <HowItWorksSection />
      </main>
      <FooterCTA />
    </div>
  );
}