"use client";

import { useState, useEffect, useCallback } from "react";
import { supabase } from "@/lib/supabase/client";
import {
  fetchAllHomeSections,
  saveHomeSection,
  type HomeSectionRecord,
} from "@/lib/homeSections";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Loader2, Save, Upload, User, Info, Target, Layers, BookOpen, Eye } from "lucide-react";

type HomeSection = HomeSectionRecord;

const CLOUD_NAME = "dfo1slmdy";
const UPLOAD_PRESET = "rahima_preset";

const ROLE_OPTIONS = [
  { label: "চেয়ারম্যান", title: "চেয়ারম্যানের বাণী" },
  { label: "পরিচালক", title: "পরিচালকের বাণী" },
] as const;

type SectionFormProps = {
  sectionKey: string;
  heading: string;
  defaultTitle: string;
  section?: HomeSection;
  saving: boolean;
  onSave: (sectionKey: string, data: Partial<HomeSection>) => Promise<void>;
};

function SectionForm({
  sectionKey,
  heading,
  defaultTitle,
  section,
  saving,
  onSave,
}: SectionFormProps) {
  const buildInitial = useCallback(
    (src?: HomeSection): HomeSection =>
      src
        ? { ...src }
        : {
            section_key: sectionKey,
            title: defaultTitle,
            subtitle: sectionKey === "director" ? "চেয়ারম্যান" : "",
            content: "",
            image_url: "",
            additional_data: {},
            is_active: true,
          },
    [sectionKey, defaultTitle]
  );

  const [formData, setFormData] = useState<HomeSection>(() => buildInitial(section));
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    setFormData(buildInitial(section));
  }, [section, buildInitial]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);

    const formDataUpload = new FormData();
    formDataUpload.append("file", file);
    formDataUpload.append("upload_preset", UPLOAD_PRESET);

    try {
      const res = await fetch(`https://api.cloudinary.com/v1_1/${CLOUD_NAME}/image/upload`, {
        method: "POST",
        body: formDataUpload,
      });
      const data = await res.json();

      if (data.secure_url) {
        setFormData((prev) => ({ ...prev, image_url: data.secure_url }));
      } else {
        console.error("Cloudinary Error:", data);
        const msg = data?.error?.message ? ` (${data.error.message})` : "";
        alert(`আপলোড ব্যর্থ হয়েছে! আবার চেষ্টা করুন।${msg}`);
      }
    } catch (error) {
      console.error("Upload error:", error);
      alert("ইন্টারনেট সংযোগ চেক করুন!");
    } finally {
      e.target.value = "";
      setUploading(false);
    }
  };

  const selectRole = (roleLabel: string, roleTitle: string) => {
    setFormData((prev) => {
      const currentTitle = (prev.title || "").trim();
      const shouldSwitchTitle =
        !currentTitle ||
        currentTitle === "পরিচালকের বাণী" ||
        currentTitle === "চেয়ারম্যানের বাণী";
      return {
        ...prev,
        subtitle: roleLabel,
        title: shouldSwitchTitle ? roleTitle : prev.title,
      };
    });
  };

  return (
    <div className="space-y-6 p-6 bg-white rounded-lg border border-gray-100 shadow-sm">
      <div className="flex justify-between items-center border-b pb-4">
        <h2 className="text-xl font-bold text-gray-800">{heading}</h2>
        <div className="flex items-center gap-2">
          <label className="text-sm font-medium text-gray-600">স্ট্যাটাস:</label>
          <input
            type="checkbox"
            checked={formData.is_active !== false}
            onChange={(e) => setFormData({ ...formData, is_active: e.target.checked })}
            className="toggle-checkbox"
          />
        </div>
      </div>

      <div className="grid gap-6">
        <div className="space-y-2">
          <label className="text-sm font-medium text-gray-700">শিরোনাম</label>
          <Input
            value={formData.title || ""}
            onChange={(e) => setFormData({ ...formData, title: e.target.value })}
            placeholder="শিরোনাম দিন"
          />
        </div>

        {sectionKey === "director" && (
          <div className="space-y-2">
            <label className="text-sm font-medium text-gray-700">পদবী / সাব-টাইটেল</label>
            <div className="flex flex-wrap gap-2 mb-2">
              {ROLE_OPTIONS.map((option) => {
                const isSelected = (formData.subtitle || "").trim() === option.label;
                return (
                  <button
                    key={option.label}
                    type="button"
                    onClick={() => selectRole(option.label, option.title)}
                    className={`px-3 py-1.5 rounded-md text-sm font-medium border transition-colors ${
                      isSelected
                        ? "bg-green-600 text-white border-green-600 shadow-sm"
                        : "bg-gray-50 text-gray-700 border-gray-300 hover:bg-green-50 hover:border-green-300"
                    }`}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
            <Input
              value={formData.subtitle || ""}
              onChange={(e) => setFormData({ ...formData, subtitle: e.target.value })}
              placeholder="যেমন: চেয়ারম্যান"
            />
          </div>
        )}

        <div className="space-y-2">
          <label className="text-sm font-medium text-gray-700">বিস্তারিত বিবরণ</label>
          <Textarea
            value={formData.content || ""}
            onChange={(e) => setFormData({ ...formData, content: e.target.value })}
            placeholder="বিস্তারিত লিখুন..."
            className="min-h-[200px]"
          />
          <p className="text-xs text-gray-400">
            💡 টিপস: Enter চেপে নতুন লাইনে যান — ওয়েবসাইটে সেই লাইন বিভাজন দেখা যাবে। যেমন: বিসমিল্লাহির রাহমানির রাহিম [Enter] এরপরের প্যারা।
          </p>
        </div>

        <div className="space-y-2">
          <label className="text-sm font-medium text-gray-700">ছবি URL</label>
          <div className="flex gap-2 items-center">
            <Input
              value={formData.image_url || ""}
              onChange={(e) => setFormData({ ...formData, image_url: e.target.value })}
              placeholder="ছবির লিংক দিন অথবা আপলোড করুন"
              className="flex-1"
            />
            <div className="relative">
              <input
                type="file"
                id={`file-${sectionKey}`}
                className="hidden"
                accept="image/*"
                onChange={handleFileUpload}
                disabled={uploading}
              />
              <label
                htmlFor={`file-${sectionKey}`}
                className={`flex items-center gap-2 px-4 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-md cursor-pointer border border-gray-300 transition-colors ${
                  uploading ? "opacity-50 cursor-not-allowed" : ""
                }`}
              >
                {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                {uploading ? "আপলোড হচ্ছে..." : "আপলোড"}
              </label>
            </div>
          </div>
          {formData.image_url && (
            <div className="mt-2 relative w-32 h-32 border rounded overflow-hidden bg-gray-50">
              <img
                src={formData.image_url}
                alt="Preview"
                className="w-full h-full object-cover"
              />
            </div>
          )}
        </div>

        <Button
          onClick={() => onSave(sectionKey, formData)}
          disabled={saving || uploading}
          className="w-full bg-green-600 hover:bg-green-700 text-white font-bold"
        >
          {saving ? <Loader2 className="animate-spin mr-2" /> : <Save className="mr-2 w-4 h-4" />}
          সংরক্ষণ করুন
        </Button>
      </div>
    </div>
  );
}

function DepartmentsForm({
  section,
  saving,
  onSave,
}: {
  section?: HomeSection;
  saving: boolean;
  onSave: (sectionKey: string, data: Partial<HomeSection>) => Promise<void>;
}) {
  const sectionKey = "departments";
  const [items, setItems] = useState<string[]>(section?.additional_data?.items || []);
  const [newItem, setNewItem] = useState("");

  useEffect(() => {
    if (section?.additional_data?.items) {
      setItems(section.additional_data.items);
    }
  }, [section]);

  const addItem = () => {
    if (newItem.trim()) {
      setItems((prev) => [...prev, newItem.trim()]);
      setNewItem("");
    }
  };

  const removeItem = (index: number) => {
    setItems((prev) => prev.filter((_, i) => i !== index));
  };

  const saveDepartments = () => {
    onSave(sectionKey, {
      ...section,
      title: section?.title || "বিভাগসমূহ",
      additional_data: { ...(section?.additional_data || {}), items },
    });
  };

  return (
    <div className="space-y-6 p-6 bg-white rounded-lg border border-gray-100 shadow-sm">
      <h2 className="text-xl font-bold text-gray-800 border-b pb-4">বিভাগসমূহ ম্যানেজমেন্ট</h2>

      <div className="space-y-4">
        <div className="flex gap-2">
          <Input
            value={newItem}
            onChange={(e) => setNewItem(e.target.value)}
            placeholder="নতুন বিভাগের নাম লিখুন..."
          />
          <Button onClick={addItem} type="button">
            যোগ করুন
          </Button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-2 mt-4">
          {items.map((item, index) => (
            <div key={index} className="flex justify-between items-center p-3 bg-gray-50 rounded border">
              <span>{item}</span>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => removeItem(index)}
                className="text-red-500 hover:text-red-700"
              >
                ডিলিট
              </Button>
            </div>
          ))}
        </div>

        <Button
          onClick={saveDepartments}
          disabled={saving}
          className="w-full bg-green-600 hover:bg-green-700 text-white font-bold mt-6"
        >
          {saving ? <Loader2 className="animate-spin mr-2" /> : <Save className="mr-2 w-4 h-4" />}
          সংরক্ষণ করুন
        </Button>
      </div>
    </div>
  );
}

type QuoteItem = {
  id: number;
  type: "quran" | "hadith" | "other";
  arabic?: string;
  bengali?: string;
  surah?: string;
  ayah?: string;
  book?: string;
  number?: string;
  text?: string;
  source?: string;
};

function migrateOldQuoteFormat(ad: any): QuoteItem[] {
  if (!ad) return [];
  if (Array.isArray(ad.quotes) && ad.quotes.length > 0) return ad.quotes;
  const type = ad.type;
  if (!type) return [];
  if (type === "quran" && ad.quran) return [{ id: 1, type: "quran", ...ad.quran }];
  if (type === "hadith" && ad.hadith) return [{ id: 1, type: "hadith", ...ad.hadith }];
  if (type === "other" && ad.other) return [{ id: 1, type: "other", ...ad.other }];
  return [];
}

function QuotesForm({
  section,
  onSave,
}: {
  section?: HomeSection;
  onSave: (sectionKey: string, data: Partial<HomeSection>) => Promise<void>;
}) {
  const sectionKey = "islamic_quotes";
  const [sectionTitle, setSectionTitle] = useState(section?.title || "কুরআন ও হাদিসের বাণী");
  const [quotes, setQuotes] = useState<QuoteItem[]>(() => migrateOldQuoteFormat(section?.additional_data));
  const [editIndex, setEditIndex] = useState<number | null>(null);
  const [editForm, setEditForm] = useState<Partial<QuoteItem>>({ type: "quran" });
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (section) {
      setSectionTitle(section.title || "কুরআন ও হাদিসের বাণী");
      setQuotes(migrateOldQuoteFormat(section.additional_data));
    }
  }, [section]);

  const startAdd = () => {
    setEditIndex(-1);
    setEditForm({ type: "quran", arabic: "", bengali: "", surah: "", ayah: "" });
  };

  const startEdit = (index: number) => {
    setEditIndex(index);
    setEditForm({ ...quotes[index] });
  };

  const cancelEdit = () => {
    setEditIndex(null);
    setEditForm({ type: "quran" });
  };

  const saveEditForm = () => {
    if (!editForm.type) return;
    const newQuote: QuoteItem = {
      id: editIndex === -1 ? Date.now() : quotes[editIndex!]?.id || Date.now(),
      type: editForm.type as QuoteItem["type"],
      arabic: editForm.arabic || "",
      bengali: editForm.bengali || "",
      surah: editForm.surah || "",
      ayah: editForm.ayah || "",
      book: editForm.book || "",
      number: editForm.number || "",
      text: editForm.text || "",
      source: editForm.source || "",
    };
    if (editIndex === -1) {
      setQuotes((prev) => [...prev, newQuote]);
    } else {
      setQuotes((prev) => prev.map((q, i) => (i === editIndex ? newQuote : q)));
    }
    cancelEdit();
  };

  const removeQuote = (index: number) => {
    setQuotes((prev) => prev.filter((_, i) => i !== index));
    if (editIndex === index) cancelEdit();
  };

  const moveQuote = (index: number, dir: -1 | 1) => {
    const newArr = [...quotes];
    const target = index + dir;
    if (target < 0 || target >= newArr.length) return;
    [newArr[index], newArr[target]] = [newArr[target], newArr[index]];
    setQuotes(newArr);
  };

  const saveQuotes = async () => {
    setIsSaving(true);
    await onSave(sectionKey, {
      ...section,
      title: sectionTitle,
      additional_data: { ...(section?.additional_data || {}), quotes },
      is_active: section?.is_active !== false,
    });
    setIsSaving(false);
  };

  const typeLabel = (t: string) => (t === "quran" ? "আল-কুরআন" : t === "hadith" ? "আল-হাদিস" : "অন্যান্য");
  const typeColor = (t: string) =>
    t === "quran"
      ? "bg-green-100 text-green-700 border-green-200"
      : t === "hadith"
      ? "bg-blue-100 text-blue-700 border-blue-200"
      : "bg-gray-100 text-gray-700 border-gray-200";

  return (
    <div className="space-y-6 p-6 bg-white rounded-lg border border-gray-100 shadow-sm">
      <h2 className="text-xl font-bold text-gray-800 border-b pb-4">বাণী ম্যানেজমেন্ট</h2>

      <div className="space-y-2">
        <label className="text-sm font-medium text-gray-700">হেডিং / শিরোনাম</label>
        <Input value={sectionTitle} onChange={(e) => setSectionTitle(e.target.value)} />
      </div>

      <div className="space-y-3">
        <div className="flex justify-between items-center">
          <h3 className="text-sm font-bold text-gray-700">বাণীসমূহ ({quotes.length}টি)</h3>
          <Button type="button" onClick={startAdd} size="sm" className="bg-green-600 hover:bg-green-700 text-white text-xs">
            + নতুন বাণী যোগ করুন
          </Button>
        </div>

        {quotes.length === 0 && (
          <p className="text-sm text-gray-400 text-center py-4 border border-dashed rounded-lg">
            কোনো বাণী নেই। নতুন বাণী যোগ করুন।
          </p>
        )}

        {quotes.map((q, i) => (
          <div key={q.id} className="flex items-center gap-3 p-3 bg-gray-50 rounded-lg border border-gray-200">
            <div className="flex flex-col gap-1">
              <button onClick={() => moveQuote(i, -1)} disabled={i === 0} className="text-gray-400 hover:text-gray-700 disabled:opacity-30 text-xs leading-none">▲</button>
              <button onClick={() => moveQuote(i, 1)} disabled={i === quotes.length - 1} className="text-gray-400 hover:text-gray-700 disabled:opacity-30 text-xs leading-none">▼</button>
            </div>
            <span className={`text-xs font-bold px-2 py-0.5 rounded-full border flex-shrink-0 ${typeColor(q.type)}`}>{typeLabel(q.type)}</span>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-gray-800 truncate">
                {q.type === "quran" ? q.surah || "(সূরা নেই)" : q.type === "hadith" ? q.book || "(গ্রন্থ নেই)" : q.source || q.text?.slice(0, 30) || "(বাণী নেই)"}
              </p>
              <p className="text-xs text-gray-500 truncate">{q.bengali?.slice(0, 60) || q.text?.slice(0, 60) || "—"}</p>
            </div>
            <div className="flex gap-1">
              <Button type="button" size="sm" variant="ghost" onClick={() => startEdit(i)} className="text-blue-600 hover:text-blue-800 text-xs px-2">সম্পাদনা</Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => removeQuote(i)} className="text-red-500 hover:text-red-700 text-xs px-2">মুছুন</Button>
            </div>
          </div>
        ))}
      </div>

      {editIndex !== null && (
        <div className="space-y-4 p-5 bg-yellow-50 rounded-lg border border-yellow-200">
          <h4 className="text-sm font-bold text-yellow-800">{editIndex === -1 ? "নতুন বাণী যোগ করুন" : "বাণী সম্পাদনা করুন"}</h4>

          <div className="space-y-2">
            <label className="text-xs font-bold text-gray-700">বাণীর ধরন</label>
            <select
              value={editForm.type || "quran"}
              onChange={(e) => setEditForm({ type: e.target.value as QuoteItem["type"] })}
              className="w-full h-9 px-3 rounded-md border border-gray-300 bg-white text-sm"
            >
              <option value="quran">আল-কুরআন</option>
              <option value="hadith">আল-হাদিস</option>
              <option value="other">অন্যান্য</option>
            </select>
          </div>

          {editForm.type === "quran" && (
            <div className="space-y-3 p-3 bg-green-50 rounded border border-green-100">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-green-700">সূরা</label>
                  <Input placeholder="যেমন: সূরা বাকারা" value={editForm.surah || ""} onChange={(e) => setEditForm((p) => ({ ...p, surah: e.target.value }))} />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-green-700">আয়াত নং</label>
                  <Input placeholder="যেমন: ২০১" value={editForm.ayah || ""} onChange={(e) => setEditForm((p) => ({ ...p, ayah: e.target.value }))} />
                </div>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-bold text-green-700">আরবি টেক্সট</label>
                <Textarea className="font-amiri text-right text-lg min-h-[70px]" placeholder="আরবি আয়াত..." value={editForm.arabic || ""} onChange={(e) => setEditForm((p) => ({ ...p, arabic: e.target.value }))} />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-bold text-green-700">বাংলা অর্থ</label>
                <Textarea placeholder="বাংলা অর্থ..." value={editForm.bengali || ""} onChange={(e) => setEditForm((p) => ({ ...p, bengali: e.target.value }))} />
              </div>
            </div>
          )}

          {editForm.type === "hadith" && (
            <div className="space-y-3 p-3 bg-blue-50 rounded border border-blue-100">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-blue-700">হাদিস গ্রন্থ</label>
                  <Input placeholder="যেমন: সহীহ বুখারী" value={editForm.book || ""} onChange={(e) => setEditForm((p) => ({ ...p, book: e.target.value }))} />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-blue-700">হাদিস নং</label>
                  <Input placeholder="যেমন: ১" value={editForm.number || ""} onChange={(e) => setEditForm((p) => ({ ...p, number: e.target.value }))} />
                </div>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-bold text-blue-700">আরবি টেক্সট (ঐচ্ছিক)</label>
                <Textarea className="font-amiri text-right text-lg min-h-[70px]" placeholder="আরবি হাদিস..." value={editForm.arabic || ""} onChange={(e) => setEditForm((p) => ({ ...p, arabic: e.target.value }))} />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-bold text-blue-700">বাংলা অনুবাদ</label>
                <Textarea placeholder="হাদিসের বাংলা অনুবাদ..." value={editForm.bengali || ""} onChange={(e) => setEditForm((p) => ({ ...p, bengali: e.target.value }))} />
              </div>
            </div>
          )}

          {editForm.type === "other" && (
            <div className="space-y-3 p-3 bg-gray-50 rounded border border-gray-200">
              <div className="space-y-1">
                <label className="text-xs font-bold text-gray-600">বাণী / উক্তি</label>
                <Textarea placeholder="বাণী লিখুন..." value={editForm.text || ""} onChange={(e) => setEditForm((p) => ({ ...p, text: e.target.value }))} />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-bold text-gray-600">উৎস / উক্তিকারী</label>
                <Input placeholder="যেমন: আল্লামা ইকবাল" value={editForm.source || ""} onChange={(e) => setEditForm((p) => ({ ...p, source: e.target.value }))} />
              </div>
            </div>
          )}

          <div className="flex gap-2">
            <Button type="button" onClick={saveEditForm} className="flex-1 bg-green-600 hover:bg-green-700 text-white text-sm">
              {editIndex === -1 ? "তালিকায় যোগ করুন" : "পরিবর্তন সংরক্ষণ করুন"}
            </Button>
            <Button type="button" onClick={cancelEdit} variant="outline" className="text-sm">বাতিল</Button>
          </div>
        </div>
      )}

      <Button onClick={saveQuotes} disabled={isSaving} className="w-full bg-green-600 hover:bg-green-700 text-white font-bold">
        {isSaving ? <Loader2 className="animate-spin mr-2" /> : <Save className="mr-2 w-4 h-4" />} সকল বাণী সংরক্ষণ করুন
      </Button>
    </div>
  );
}

function MissionVisionForm({
  section,
  onSave,
}: {
  section?: HomeSection;
  onSave: (sectionKey: string, data: Partial<HomeSection>) => Promise<void>;
}) {
  const sectionKey = "mission_vision";
  const buildInitial = useCallback(
    (src?: HomeSection): HomeSection =>
      src
        ? { ...src }
        : {
            section_key: sectionKey,
            title: "লক্ষ্য ও উদ্দেশ্য",
            content: "",
            additional_data: { mission: "", vision: "" },
            is_active: true,
          },
    []
  );
  const [formData, setFormData] = useState<HomeSection>(() => buildInitial(section));
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setFormData(buildInitial(section));
  }, [section, buildInitial]);

  const handleDataChange = (field: string, value: string) => {
    setFormData((prev) => ({
      ...prev,
      additional_data: {
        ...(prev.additional_data || {}),
        [field]: value,
      },
    }));
  };

  const saveMissionVision = async () => {
    setSaving(true);
    await onSave(sectionKey, {
      ...formData,
      is_active: formData.is_active !== false,
    });
    setSaving(false);
  };

  return (
    <div className="space-y-6 p-6 bg-white rounded-lg border border-gray-100 shadow-sm">
      <h2 className="text-xl font-bold text-gray-800 border-b pb-4">লক্ষ্য ও উদ্দেশ্য ম্যানেজমেন্ট</h2>

      <div className="grid gap-6">
        <div className="space-y-2">
          <label className="text-sm font-medium text-gray-700">হেডিং / শিরোনাম</label>
          <Input
            value={formData.title}
            onChange={(e) => setFormData({ ...formData, title: e.target.value })}
          />
        </div>

        <div className="space-y-4 p-4 bg-green-50 rounded-lg border border-green-100">
          <div className="space-y-2">
            <label className="text-sm font-bold text-green-700 flex items-center gap-2">
              <Target className="w-4 h-4" /> আমাদের লক্ষ্য (Mission)
            </label>
            <Textarea
              placeholder="আমাদের লক্ষ্য সম্পর্কে লিখুন..."
              value={formData.additional_data?.mission || ""}
              onChange={(e) => handleDataChange("mission", e.target.value)}
              className="min-h-[120px]"
            />
            <p className="text-xs text-gray-400">💡 Enter চেপে নতুন লাইনে যান — ওয়েবসাইটে সেই বিভাজন দেখা যাবে।</p>
          </div>

          <div className="space-y-2">
            <label className="text-sm font-bold text-green-700 flex items-center gap-2">
              <Eye className="w-4 h-4" /> আমাদের উদ্দেশ্য (Vision)
            </label>
            <Textarea
              placeholder="আমাদের উদ্দেশ্য সম্পর্কে লিখুন..."
              value={formData.additional_data?.vision || ""}
              onChange={(e) => handleDataChange("vision", e.target.value)}
              className="min-h-[120px]"
            />
            <p className="text-xs text-gray-400">💡 Enter চেপে নতুন লাইনে যান — ওয়েবসাইটে সেই বিভাজন দেখা যাবে।</p>
          </div>
        </div>

        <Button onClick={saveMissionVision} disabled={saving} className="w-full bg-green-600 hover:bg-green-700">
          {saving ? <Loader2 className="animate-spin mr-2" /> : <Save className="mr-2 w-4 h-4" />} সংরক্ষণ করুন
        </Button>
      </div>
    </div>
  );
}

export default function HomeContentManagement() {
  const [loading, setLoading] = useState(true);
  const [sections, setSections] = useState<Record<string, HomeSection>>({});
  const [saving, setSaving] = useState(false);

  const fetchSections = useCallback(async () => {
    setLoading(true);
    const { data, error } = await fetchAllHomeSections(supabase);

    if (error) {
      console.error("Error fetching sections:", error);
    } else {
      setSections(data);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    fetchSections();
  }, [fetchSections]);

  const handleSave = useCallback(
    async (sectionKey: string, data: Partial<HomeSection>) => {
      setSaving(true);
      const existing = sections[sectionKey];

      const { error } = await saveHomeSection(
        supabase,
        sectionKey,
        {
          title: data.title ?? existing?.title ?? "",
          subtitle: data.subtitle ?? existing?.subtitle ?? "",
          content: data.content ?? existing?.content ?? "",
          image_url: data.image_url ?? existing?.image_url ?? "",
          additional_data: data.additional_data ?? existing?.additional_data ?? {},
          is_active: data.is_active !== undefined ? data.is_active : true,
        },
        existing?.id
      );

      if (error) {
        alert("সংরক্ষণ করা যায়নি: " + error.message);
      } else {
        alert("সফলভাবে সংরক্ষণ করা হয়েছে!");
        await fetchSections();
      }
      setSaving(false);
    },
    [sections, fetchSections]
  );

  if (loading) {
    return (
      <div className="flex justify-center items-center h-96">
        <Loader2 className="w-10 h-10 animate-spin text-green-600" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-gray-800">হোম পেজ কন্টেন্ট ম্যানেজমেন্ট</h1>

      <Tabs defaultValue="director" className="w-full">
        <TabsList className="grid w-full grid-cols-2 sm:grid-cols-5 lg:w-[680px] h-auto">
          <TabsTrigger value="director">
            <User className="w-4 h-4 mr-2" /> চেয়ারম্যান
          </TabsTrigger>
          <TabsTrigger value="quotes">
            <BookOpen className="w-4 h-4 mr-2" /> বাণী
          </TabsTrigger>
          <TabsTrigger value="about">
            <Info className="w-4 h-4 mr-2" /> সম্পর্কে
          </TabsTrigger>
          <TabsTrigger value="mission">
            <Target className="w-4 h-4 mr-2" /> লক্ষ্য
          </TabsTrigger>
          <TabsTrigger value="departments">
            <Layers className="w-4 h-4 mr-2" /> বিভাগ
          </TabsTrigger>
        </TabsList>

        <div className="mt-6">
          <TabsContent value="director">
            <SectionForm
              sectionKey="director"
              heading="চেয়ারম্যানের বাণী"
              defaultTitle="চেয়ারম্যানের বাণী"
              section={sections["director"]}
              saving={saving}
              onSave={handleSave}
            />
          </TabsContent>
          <TabsContent value="quotes">
            <QuotesForm section={sections["islamic_quotes"]} onSave={handleSave} />
          </TabsContent>
          <TabsContent value="about">
            <SectionForm
              sectionKey="about"
              heading="মাদ্রাসা পরিচিতি"
              defaultTitle="আমাদের সম্পর্কে"
              section={sections["about"]}
              saving={saving}
              onSave={handleSave}
            />
          </TabsContent>
          <TabsContent value="mission">
            <MissionVisionForm section={sections["mission_vision"]} onSave={handleSave} />
          </TabsContent>
          <TabsContent value="departments">
            <DepartmentsForm section={sections["departments"]} saving={saving} onSave={handleSave} />
          </TabsContent>
        </div>
      </Tabs>
    </div>
  );
}
