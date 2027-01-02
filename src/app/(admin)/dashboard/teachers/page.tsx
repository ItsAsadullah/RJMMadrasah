"use client";

import { useState, useEffect } from "react";
import { supabase } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { 
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter 
} from "@/components/ui/dialog";
import { 
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow 
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Plus, Edit, Trash2, Loader2, User, Phone, BookOpen, School, Upload } from "lucide-react";
import TeacherStatusDialog, { type StatusTeacher } from "@/components/dashboard/teachers/TeacherStatusDialog";
import { getTeacherStatus, isInactiveTeacher, type TeacherStatus } from "@/lib/teacherStatus";

export default function TeacherManagement() {
  const [teachers, setTeachers] = useState<any[]>([]);
  const [branches, setBranches] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [isOpen, setIsOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [selectedBranch, setSelectedBranch] = useState("all");
  // Status filter is client-side: select("*") stays safe before the
  // teacher-status migration runs (rows then have no status = active).
  const [statusFilter, setStatusFilter] = useState<"active" | "inactive" | "all">("active");
  const [statusTeacher, setStatusTeacher] = useState<(StatusTeacher & { target: TeacherStatus }) | null>(null);

  // Alert Dialog State
  const [alertOpen, setAlertOpen] = useState(false);
  const [alertConfig, setAlertConfig] = useState<{
    title: string;
    description: string;
    action: () => Promise<void>;
  }>({ title: "", description: "", action: async () => {} });

  // Form State
  const [formData, setFormData] = useState({ 
    id: "", 
    name: "", 
    phone: "", 
    designation: "", 
    subject_specialty: "", 
    user_id: "", 
    password: "",
    branch_id: "",
    image_url: "",
    salary_amount: ""
  });
  const [isEdit, setIsEdit] = useState(false);
  const [uploading, setUploading] = useState(false);

  // Cloudinary Config
  const CLOUD_NAME = "dfo1slmdy";
  const UPLOAD_PRESET = "rahima_preset";

  async function fetchBranches() {
    const { data } = await supabase.from("branches").select("*");
    if (data) setBranches(data);
  }

  async function fetchTeachers() {
    setLoading(true);
    let query = supabase.from("teachers").select(`
      *,
      branches (
        name
      )
    `).order("created_at", { ascending: false });

    if (selectedBranch !== "all") {
      query = query.eq("branch_id", selectedBranch);
    }

    const { data, error } = await query;
    if (data) setTeachers(data);
    setLoading(false);
  }

  useEffect(() => {
    fetchBranches();
  }, []);

  useEffect(() => {
    fetchTeachers();
  }, [selectedBranch]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files || e.target.files.length === 0) return;
    setUploading(true);

    const file = e.target.files[0];
    const formDataUpload = new FormData();
    formDataUpload.append("file", file);
    formDataUpload.append("upload_preset", UPLOAD_PRESET);

    try {
        const res = await fetch(`https://api.cloudinary.com/v1_1/${CLOUD_NAME}/upload`, { 
            method: "POST", 
            body: formDataUpload 
        });
        const data = await res.json();
        
        if (data.secure_url) {
            setFormData(prev => ({ ...prev, image_url: data.secure_url }));
        } else {
            console.error("Cloudinary Error:", data);
            alert("আপলোড ব্যর্থ হয়েছে! আবার চেষ্টা করুন।");
        }
    } catch (error) {
        console.error("Upload error:", error);
        alert("ইন্টারনেট সংযোগ চেক করুন!");
    }
    setUploading(false);
  };

  const confirmAction = (title: string, description: string, action: () => Promise<void>) => {
    setAlertConfig({ title, description, action });
    setAlertOpen(true);
  };

  const handleAlertConfirm = async () => {
    await alertConfig.action();
    setAlertOpen(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsOpen(false); // Close modal first

    confirmAction(
        isEdit ? "শিক্ষক তথ্য আপডেট" : "নতুন শিক্ষক যোগ",
        isEdit ? "আপনি কি নিশ্চিত এই শিক্ষকের তথ্য আপডেট করতে চান?" : "আপনি কি নিশ্চিত এই নতুন শিক্ষককে যুক্ত করতে চান?",
        async () => {
            setIsSubmitting(true);

            const payload = {
                name: formData.name,
                phone: formData.phone,
                designation: formData.designation,
                subject_specialty: formData.subject_specialty,
                user_id: formData.user_id,
                
                branch_id: formData.branch_id ? parseInt(formData.branch_id) : null,
                image_url: formData.image_url,
                salary_amount: formData.salary_amount ? parseFloat(formData.salary_amount) : 0
            };
        
            let error;
            if (isEdit && formData.id) {
                const { error: err } = await supabase.from("teachers").update(payload).eq("id", formData.id);
                error = err;
            } else {
                const { error: err } = await supabase.from("teachers").insert([payload]);
                error = err;
            }
        
            if (error) {
                alert("সমস্যা হয়েছে: " + error.message);
                setIsOpen(true); // Re-open modal on error
            } else {
                resetForm();
                fetchTeachers();
            }
            setIsSubmitting(false);
        }
    );
  };

  const resetForm = () => {
    setFormData({ 
      id: "", 
      name: "", 
      phone: "", 
      designation: "", 
      subject_specialty: "", 
      user_id: "", 
      password: "",
      branch_id: "",
      image_url: "",
      salary_amount: ""
    });
  };

  const handleDelete = async (id: string) => {
    confirmAction(
        "শিক্ষক মুছে ফেলা",
        "আপনি কি নিশ্চিত এই শিক্ষককে ডিলিট করতে চান? এই অ্যাকশনটি ফিরিয়ে নেওয়া যাবে না।",
        async () => {
            const { error } = await supabase.from("teachers").delete().eq("id", id);
            if (error) {
                alert("ডিলিট করতে সমস্যা হয়েছে: " + error.message);
            } else {
                fetchTeachers();
            }
        }
    );
  };

  const openEdit = (teacher: any) => {
      setFormData({
        id: teacher.id || "",
        name: teacher.name || "",
        phone: teacher.phone || "",
        designation: teacher.designation || "",
        subject_specialty: teacher.subject_specialty || "",
        user_id: teacher.user_id || "",
        password: "",
        branch_id: teacher.branch_id ? String(teacher.branch_id) : "",
        image_url: teacher.image_url || "",
        salary_amount: teacher.salary_amount ? String(teacher.salary_amount) : ""
      });
      setIsEdit(true);
      setIsOpen(true);
  };

  const openAdd = () => {
      resetForm();
      setIsEdit(false);
      setIsOpen(true);
  };

  const activeCount = teachers.filter((t) => !isInactiveTeacher(t)).length;
  const inactiveCount = teachers.length - activeCount;
  const filteredTeachers = teachers.filter((t) =>
    statusFilter === "all" ? true
    : statusFilter === "inactive" ? isInactiveTeacher(t)
    : !isInactiveTeacher(t)
  );
  const emptyMessage = statusFilter === "inactive"
    ? "কোনো নিষ্ক্রিয় শিক্ষক/স্টাফ নেই"
    : statusFilter === "active"
      ? "কোনো সক্রিয় শিক্ষক/স্টাফ নেই"
      : "কোনো তথ্য নেই";

  const statusBadge = (t: any) => {
    const status = getTeacherStatus(t.status);
    return (
      <div>
        <span className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-bold ${status.className}`}>
          {status.label}
        </span>
        {isInactiveTeacher(t) && t.inactive_reason && (
          <p className="text-[11px] text-gray-500 mt-1">কারণ: {t.inactive_reason}</p>
        )}
      </div>
    );
  };

  const statusActionButton = (t: any) => (
    <Button
      variant="outline"
      size="sm"
      className={isInactiveTeacher(t)
        ? "h-7 text-[11px] border-green-200 text-green-700 hover:bg-green-50"
        : "h-7 text-[11px] border-slate-200 text-slate-600 hover:bg-slate-50"}
      onClick={() => setStatusTeacher({ ...t, target: isInactiveTeacher(t) ? "active" : "inactive" })}
    >
      {isInactiveTeacher(t) ? "সক্রিয় করুন" : "নিষ্ক্রিয় করুন"}
    </Button>
  );

  return (
    <div className="p-3 sm:p-4 md:p-6 space-y-4 md:space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center bg-white p-3 sm:p-4 rounded-xl border shadow-sm gap-3">
        <div>
            <h1 className="text-xl sm:text-2xl font-bold text-gray-800 flex items-center gap-2">
                <User className="w-5 h-5 sm:w-6 sm:h-6 text-blue-600"/> শিক্ষক তালিকা
            </h1>
            <p className="text-xs sm:text-sm text-gray-500">মাদ্রাসার সকল শিক্ষক/স্টাফদের তালিকা ও তথ্য</p>
        </div>
        <Button onClick={openAdd} className="bg-blue-600 hover:bg-blue-700 h-9 text-sm w-full sm:w-auto">
            <Plus className="w-4 h-4 mr-2"/> নতুন শিক্ষক
        </Button>
      </div>

      {/* Branch Tabs */}
      <div className="w-full">
        <Tabs defaultValue="all" value={selectedBranch} onValueChange={setSelectedBranch} className="w-full">
          <TabsList className="flex w-full overflow-x-auto h-auto p-1 bg-gray-100 rounded-lg gap-1 scrollbar-thin">
            <TabsTrigger value="all" className="shrink-0 text-xs sm:text-sm data-[state=active]:bg-white data-[state=active]:shadow-sm">
              সকল শাখা
            </TabsTrigger>
            {branches.map((branch) => (
              <TabsTrigger key={branch.id} value={String(branch.id)} className="shrink-0 text-xs sm:text-sm data-[state=active]:bg-white data-[state=active]:shadow-sm">
                {branch.name}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      </div>

      {/* Status Tabs */}
      <div className="w-full">
        <Tabs value={statusFilter} onValueChange={(v) => setStatusFilter(v as typeof statusFilter)} className="w-full">
          <TabsList className="flex w-full sm:w-auto overflow-x-auto h-auto p-1 bg-gray-100 rounded-lg gap-1 scrollbar-thin">
            <TabsTrigger value="active" className="shrink-0 text-xs sm:text-sm data-[state=active]:bg-white data-[state=active]:shadow-sm">
              সক্রিয় ({activeCount})
            </TabsTrigger>
            <TabsTrigger value="inactive" className="shrink-0 text-xs sm:text-sm data-[state=active]:bg-white data-[state=active]:shadow-sm">
              নিষ্ক্রিয় ({inactiveCount})
            </TabsTrigger>
            <TabsTrigger value="all" className="shrink-0 text-xs sm:text-sm data-[state=active]:bg-white data-[state=active]:shadow-sm">
              সকল ({teachers.length})
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      <div className="hidden md:block bg-white rounded-xl border shadow-sm overflow-hidden">
        <Table>
            <TableHeader className="bg-gray-50">
                <TableRow>
                    <TableHead>নাম</TableHead>
                    <TableHead>অবস্থা</TableHead>
                    <TableHead>পদবী</TableHead>
                    <TableHead>শাখা</TableHead>
                    <TableHead>মোবাইল</TableHead>
                    <TableHead>বিষয় দক্ষতা</TableHead>
                    <TableHead className="text-right">নির্ধারিত বেতন</TableHead>
                    <TableHead className="text-right">অ্যাকশন</TableHead>
                </TableRow>
            </TableHeader>
            <TableBody>
                {loading ? (
                    <TableRow><TableCell colSpan={8} className="text-center py-10"><Loader2 className="animate-spin mx-auto text-blue-600"/></TableCell></TableRow>
                ) : filteredTeachers.length === 0 ? (
                    <TableRow><TableCell colSpan={8} className="text-center py-10 text-gray-400">{emptyMessage}</TableCell></TableRow>
                ) : (
                    filteredTeachers.map((t) => (
                        <TableRow key={t.id} className={isInactiveTeacher(t) ? "opacity-70" : undefined}>
                            <TableCell className="font-bold text-gray-700">{t.name}</TableCell>
                            <TableCell>{statusBadge(t)}</TableCell>
                            <TableCell>{t.designation}</TableCell>
                            <TableCell>
                              {t.branches ? (
                                <span className="flex items-center gap-1 text-gray-600 text-sm">
                                  <School className="w-3 h-3" /> {t.branches.name}
                                </span>
                              ) : (
                                <span className="text-gray-400 text-xs italic">নির্ধারিত নেই</span>
                              )}
                            </TableCell>
                            <TableCell className="font-mono">{t.phone}</TableCell>
                            <TableCell><span className="bg-blue-50 text-blue-600 px-2 py-1 rounded text-xs">{t.subject_specialty}</span></TableCell>
                            <TableCell className="text-right font-bold text-teal-700">{t.salary_amount ? `৳ ${t.salary_amount}` : "-"}</TableCell>
                            <TableCell className="text-right whitespace-nowrap">
                                {statusActionButton(t)}
                                <Button variant="ghost" size="icon" onClick={() => openEdit(t)}><Edit className="w-4 h-4 text-gray-500"/></Button>
                                <Button variant="ghost" size="icon" onClick={() => handleDelete(t.id)}><Trash2 className="w-4 h-4 text-red-400"/></Button>
                            </TableCell>
                        </TableRow>
                    ))
                )}
            </TableBody>
        </Table>
      </div>

      <div className="md:hidden space-y-2">
        {loading ? (
          <div className="bg-white rounded-xl border shadow-sm p-6 text-center">
            <Loader2 className="animate-spin mx-auto text-blue-600"/>
          </div>
        ) : filteredTeachers.length === 0 ? (
          <div className="bg-white rounded-xl border shadow-sm p-6 text-center text-gray-400 text-sm">{emptyMessage}</div>
        ) : (
          filteredTeachers.map((t) => (
            <div key={t.id} className={`bg-white rounded-xl border shadow-sm p-3 space-y-2 ${isInactiveTeacher(t) ? "opacity-70" : ""}`}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="font-bold text-gray-800 text-sm truncate">{t.name || "-"}</h3>
                  <p className="text-xs text-gray-500">{t.designation || "পদবী নেই"}</p>
                  <div className="mt-1">{statusBadge(t)}</div>
                  <p className="text-[10px] font-bold text-teal-600 mt-1">বেতন: ৳ {t.salary_amount || "0"}</p>
                </div>
                <div className="flex items-center gap-1">
                  <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => openEdit(t)}><Edit className="w-3.5 h-3.5 text-gray-500"/></Button>
                  <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => handleDelete(t.id)}><Trash2 className="w-3.5 h-3.5 text-red-400"/></Button>
                </div>
              </div>
              <div>{statusActionButton(t)}</div>

              <div className="grid grid-cols-2 gap-x-2 gap-y-1 text-[11px] text-gray-600">
                <p className="col-span-2 flex items-center gap-1">
                  <School className="w-3 h-3 text-gray-400" />
                  {t.branches?.name || "নির্ধারিত নেই"}
                </p>
                <p className="col-span-2 font-mono">{t.phone || "-"}</p>
                <p className="col-span-2">
                  <span className="bg-blue-50 text-blue-600 px-2 py-0.5 rounded text-[10px]">{t.subject_specialty || "দক্ষতা নেই"}</span>
                </p>
              </div>
            </div>
          ))
        )}
      </div>

      <Dialog open={isOpen} onOpenChange={setIsOpen}>
          <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
              <DialogHeader><DialogTitle>{isEdit ? "শিক্ষক তথ্য সংশোধন" : "নতুন শিক্ষক যোগ করুন"}</DialogTitle></DialogHeader>
              <form onSubmit={handleSubmit} className="space-y-4 py-4">
                  <div className="space-y-1">
                    <label className="text-sm font-bold text-gray-600">শাখা নির্বাচন করুন</label>
                    <Select 
                      value={formData.branch_id} 
                      onValueChange={(value) => setFormData({...formData, branch_id: value})}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="শাখা নির্বাচন করুন" />
                      </SelectTrigger>
                      <SelectContent>
                        {branches.map((branch) => (
                          <SelectItem key={branch.id} value={String(branch.id)}>
                            {branch.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1"><label className="text-sm font-bold text-gray-600">নাম</label><Input value={formData.name} onChange={e => setFormData({...formData, name: e.target.value})} required placeholder="শিক্ষকের নাম" /></div>
                  <div className="space-y-1"><label className="text-sm font-bold text-gray-600">পদবী</label><Input value={formData.designation} onChange={e => setFormData({...formData, designation: e.target.value})} placeholder="যেমন: সহকারী শিক্ষক" /></div>
                  <div className="space-y-1"><label className="text-sm font-bold text-gray-600">মোবাইল</label><Input value={formData.phone} onChange={e => setFormData({...formData, phone: e.target.value})} placeholder="01XXXXXXXXX" /></div>
                  <div className="space-y-1"><label className="text-sm font-bold text-gray-600">নির্ধারিত মাসিক বেতন (৳)</label><Input type="number" value={formData.salary_amount} onChange={e => setFormData({...formData, salary_amount: e.target.value})} placeholder="যেমন: 10000" /></div>
                  <div className="space-y-1"><label className="text-sm font-bold text-gray-600">বিষয় দক্ষতা</label><Input value={formData.subject_specialty} onChange={e => setFormData({...formData, subject_specialty: e.target.value})} placeholder="যেমন: আরবি, বাংলা" /></div>
                  
                  <div className="space-y-1">
                    <label className="text-sm font-bold text-gray-600">শিক্ষকের ছবি (ঐচ্ছিক)</label>
                    <div className="flex gap-2 items-center">
                        <Input 
                            value={formData.image_url || ""} 
                            onChange={(e) => setFormData({...formData, image_url: e.target.value})} 
                            placeholder="ছবির লিংক অথবা আপলোড করুন" 
                            className="flex-1"
                        />
                        <div className="relative">
                            <input 
                                type="file" 
                                id="teacher-photo" 
                                className="hidden" 
                                accept="image/*"
                                onChange={handleFileUpload}
                                disabled={uploading}
                            />
                            <label 
                                htmlFor="teacher-photo" 
                                className={`flex items-center gap-2 px-4 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-md cursor-pointer border border-gray-300 transition-colors ${uploading ? 'opacity-50 cursor-not-allowed' : ''}`}
                            >
                                {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                                {uploading ? "আপলোড..." : "আপলোড"}
                            </label>
                        </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4 bg-gray-50 p-3 rounded-lg border border-gray-100">
                    <div className="sm:col-span-2 text-xs font-bold text-gray-500 uppercase">লগইন তথ্য</div>
                    <div className="space-y-1">
                        <label className="text-sm font-bold text-gray-600">ইউজার আইডি</label>
                        <Input value={formData.user_id} onChange={e => setFormData({...formData, user_id: e.target.value})} placeholder="teacher123" />
                    </div>
                    <div className="space-y-1">
                        <label className="text-sm font-bold text-gray-600">পাসওয়ার্ড</label>
                        <Input value={formData.password} onChange={e => setFormData({...formData, password: e.target.value})} placeholder="******" type="password" autoComplete="new-password" />
                    </div>
                  </div>

                  <DialogFooter>
                      <Button type="button" variant="outline" onClick={() => setIsOpen(false)}>বাতিল</Button>
                      <Button type="submit" disabled={isSubmitting} className="bg-blue-600">{isSubmitting ? <Loader2 className="animate-spin"/> : "সংরক্ষণ করুন"}</Button>
                  </DialogFooter>
              </form>
          </DialogContent>
      </Dialog>

      {statusTeacher && (
        <TeacherStatusDialog
          key={statusTeacher.id}
          teacher={statusTeacher}
          initialStatus={statusTeacher.target}
          onClose={() => setStatusTeacher(null)}
          onUpdated={(row) => setTeachers((prev) =>
            prev.map((t) => (t.id === row.id ? { ...t, ...row } : t))
          )}
        />
      )}

      <AlertDialog open={alertOpen} onOpenChange={setAlertOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{alertConfig.title}</AlertDialogTitle>
            <AlertDialogDescription>
              {alertConfig.description}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>বাতিল</AlertDialogCancel>
            <AlertDialogAction onClick={handleAlertConfirm} className="bg-red-600 hover:bg-red-700">
              নিশ্চিত করুন
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
