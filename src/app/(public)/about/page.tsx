import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "আমাদের সম্পর্কে",
  description:
    "রহিমা জান্নাত মহিলা মাদ্রাসার প্রতিষ্ঠার ইতিহাস, লক্ষ্য ও উদ্দেশ্য, শাখাসমূহ এবং শিক্ষা কার্যক্রম সম্পর্কে বিস্তারিত জানুন।",
  alternates: { canonical: "https://rjmm.edu.bd/about" },
  openGraph: {
    type: "website",
    title: "আমাদের সম্পর্কে — রহিমা জান্নাত মহিলা মাদ্রাসা",
    description:
      "প্রতিষ্ঠানের ইতিহাস, লক্ষ্য ও উদ্দেশ্য এবং শাখাসমূহ সম্পর্কে জানুন।",
    url: "https://rjmm.edu.bd/about",
    images: [{ url: "https://rjmm.edu.bd/og-image.png", width: 1200, height: 630, alt: "রহিমা জান্নাত মহিলা মাদ্রাসা" }],
  },
};

export default function AboutPage() {
  return (
    <div className="max-w-4xl mx-auto p-6 md:p-10 bg-white">
      <h1 className="text-3xl font-bold text-gray-900 mb-4">আমাদের সম্পর্কে</h1>
      <p className="text-gray-700 leading-relaxed mb-4">রহিমা জান্নাত মহিলা মাদ্রাসা ঝিনাইদহ জেলার হলিধানী ও চাঁন্দুয়ালী শাখায় পরিচালিত একটি দ্বীনি শিক্ষা প্রতিষ্ঠান। এখানে নূরানী, হিফজুল কুরআন ও কিতাব বিভাগে শিক্ষা দেওয়া হয়।</p>
      <h2 className="text-xl font-bold mt-6 mb-2">লক্ষ্য ও উদ্দেশ্য</h2>
      <p className="text-gray-700 leading-relaxed">কুরআন-সুন্নাহর আলোকে আদর্শ, চরিত্রবান ও শিক্ষিত প্রজন্ম গড়ে তোলা এবং শিক্ষার্থীদের দ্বীনি ও দুনিয়াবি উভয় শিক্ষায় যোগ্য করে তোলা।</p>
      <h2 className="text-xl font-bold mt-6 mb-2">শাখাসমূহ</h2>
      <p className="text-gray-700">হলিধানী বাজার শাখা ও চাঁন্দুয়ালী শাখা। ভর্তি ও অন্যান্য তথ্যের জন্য যোগাযোগ পেজ দেখুন।</p>
    </div>
  );
}
