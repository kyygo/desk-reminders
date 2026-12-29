import {
  BookOpen,
  Briefcase,
  Code2,
  Coffee,
  GraduationCap,
  Heart,
  Home,
  List,
  Music,
  Plane,
  ShoppingBag,
  Sparkles,
  Star,
  Target,
} from "lucide-react";

interface IconGlyphProps {
  name: string;
  size?: number;
  className?: string;
  strokeWidth?: number;
}

export function IconGlyph({
  name,
  size = 14,
  className = "",
  strokeWidth = 2.1,
}: IconGlyphProps) {
  const props = { size, className, strokeWidth };
  switch (name) {
    case "briefcase":
      return <Briefcase {...props} />;
    case "home":
      return <Home {...props} />;
    case "sparkles":
      return <Sparkles {...props} />;
    case "shopping-bag":
      return <ShoppingBag {...props} />;
    case "book-open":
      return <BookOpen {...props} />;
    case "code":
      return <Code2 {...props} />;
    case "heart":
      return <Heart {...props} />;
    case "star":
      return <Star {...props} />;
    case "target":
      return <Target {...props} />;
    case "graduation-cap":
      return <GraduationCap {...props} />;
    case "music":
      return <Music {...props} />;
    case "plane":
      return <Plane {...props} />;
    case "coffee":
      return <Coffee {...props} />;
    case "list":
    default:
      return <List {...props} />;
  }
}
