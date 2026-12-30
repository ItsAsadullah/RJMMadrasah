import Navbar from "@/components/shared/Navbar";
import Footer from "@/components/shared/Footer";
import MobileBottomNav from "@/components/shared/MobileBottomNav";
export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return (<div className="flex flex-col min-h-screen pb-16 md:pb-0"><Navbar /><main className="flex-grow">{children}</main><Footer /><MobileBottomNav /></div>);
}
