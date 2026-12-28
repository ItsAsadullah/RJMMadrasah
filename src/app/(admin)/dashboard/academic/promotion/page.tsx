'use client';

import { useState, useEffect, useMemo } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import {
  getBranches,
  getClasses,
  getExams,
  getPromotionList,
  promoteStudents,
  getAutoPromotionPreview,
  promoteDepartmentAuto,
  type AutoPromotionPreviewRow,
  type AutoPromotionResultItem,
} from './actions';
import {
  findMatchingHifzTargetClass,
  findMatchingNooraniTargetClass,
  getNextNooraniClassName,
  isHifzDepartment,
  isNooraniDepartment,
  PromotionStudent,
} from './utils';
import {
  Loader2,
  ArrowRight,
  Save,
  RotateCw,
  AlertTriangle,
  Download,
  History,
  Sparkles,
  CheckCircle2,
  Users,
  CalendarDays,
} from "lucide-react";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import Link from "next/link";

function recalculateSequentialRolls(list: PromotionStudent[]): PromotionStudent[] {
  let nextRoll = 1;
  return list.map((student) => {
    if (student.status === 'passed' || student.status === 'manual_passed') {
      return { ...student, new_roll: nextRoll++ };
    }
    return { ...student, new_roll: undefined };
  });
}

export default function PromotionPage() {
  const [branches, setBranches] = useState<any[]>([]);
  const [classes, setClasses] = useState<any[]>([]);
  const [targetClasses, setTargetClasses] = useState<any[]>([]);
  const [exams, setExams] = useState<any[]>([]);

  const [selectedBranch, setSelectedBranch] = useState<string>('');
  const [academicYear, setAcademicYear] = useState<string>('2026');
  const [targetYear, setTargetYear] = useState<string>('2027');

  // Auto promotion state
  const [autoExamId, setAutoExamId] = useState<string>('none');
  const [autoLoading, setAutoLoading] = useState(false);
  const [autoProcessing, setAutoProcessing] = useState(false);
  const [autoPreview, setAutoPreview] = useState<AutoPromotionPreviewRow[]>([]);
  const [selectedAutoClassIds, setSelectedAutoClassIds] = useState<string[]>([]);
  const [showAutoConfirm, setShowAutoConfirm] = useState(false);
  const [autoResults, setAutoResults] = useState<AutoPromotionResultItem[] | null>(null);
  const [autoProgressText, setAutoProgressText] = useState<string>('');

  // Single-class promotion state
  const [loading, setLoading] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [fromClass, setFromClass] = useState<string>('');
  const [toClass, setToClass] = useState<string>('');
  const [examId, setExamId] = useState<string>('');
  const [students, setStudents] = useState<PromotionStudent[]>([]);
  const [showConfirm, setShowConfirm] = useState(false);

  const promotedCount = useMemo(
    () => students.filter((s) => s.status === 'passed' || s.status === 'manual_passed').length,
    [students]
  );

  // Initial Load: Branches
  useEffect(() => {
    const loadBranches = async () => {
      try {
        const data = await getBranches();
        setBranches(data || []);
      } catch (e) {
        console.error(e);
      }
    };
    loadBranches();
  }, []);

  // Auto update target year
  useEffect(() => {
    const nextYear = String(parseInt(academicYear, 10) + 1);
    setTargetYear(nextYear);
  }, [academicYear]);

  // When Branch or Year changes -> Fetch Classes, Target Classes, Exams, and Auto Preview
  useEffect(() => {
    if (!selectedBranch) {
      setClasses([]);
      setTargetClasses([]);
      setExams([]);
      setAutoPreview([]);
      setSelectedAutoClassIds([]);
      return;
    }

    const fromY = parseInt(academicYear, 10);
    const toY = fromY + 1;

    const loadAll = async () => {
      setAutoLoading(true);
      try {
        const [cls, tCls, exms, preview] = await Promise.all([
          getClasses(selectedBranch, fromY),
          getClasses(selectedBranch, toY),
          getExams(fromY, selectedBranch),
          getAutoPromotionPreview(selectedBranch, fromY, toY),
        ]);
        setClasses(cls || []);
        setTargetClasses(tCls || []);
        setExams(exms || []);
        setAutoPreview(preview || []);
        setSelectedAutoClassIds(
          (preview || []).filter((r) => r.canPromote).map((r) => r.fromClassId)
        );
        setAutoResults(null);
      } catch (e: any) {
        console.error(e);
        alert("তথ্য লোড করা যায়নি: " + (e?.message || "Unknown error"));
      } finally {
        setAutoLoading(false);
      }
    };
    loadAll();
  }, [selectedBranch, academicYear]);

  // Auto-select matching To Class when From Class changes in single-class tab
  useEffect(() => {
    if (!fromClass || !targetClasses.length) {
      setToClass('');
      return;
    }
    const source = classes.find((c) => c.id === fromClass);
    if (!source) {
      setToClass('');
      return;
    }
    if (isHifzDepartment(source.department)) {
      const matched = findMatchingHifzTargetClass(targetClasses, source.name);
      setToClass(matched ? matched.id : '');
      return;
    }
    if (isNooraniDepartment(source.department)) {
      const nextName = getNextNooraniClassName(source.name);
      if (nextName) {
        const matched = findMatchingNooraniTargetClass(targetClasses, nextName);
        if (matched) {
          setToClass(matched.id);
          return;
        }
      }
    }
    setToClass('');
  }, [fromClass, classes, targetClasses]);

  const refreshAutoPreview = async () => {
    if (!selectedBranch) return;
    setAutoLoading(true);
    try {
      const fromY = parseInt(academicYear, 10);
      const toY = parseInt(targetYear, 10);
      const [tCls, preview] = await Promise.all([
        getClasses(selectedBranch, toY),
        getAutoPromotionPreview(selectedBranch, fromY, toY),
      ]);
      setTargetClasses(tCls || []);
      setAutoPreview(preview || []);
      setSelectedAutoClassIds(
        (preview || []).filter((r) => r.canPromote).map((r) => r.fromClassId)
      );
    } catch (e: any) {
      console.error(e);
      alert("প্রিভিউ লোড করা যায়নি: " + (e?.message || "Unknown error"));
    } finally {
      setAutoLoading(false);
    }
  };

  const toggleAutoClass = (classId: string, checked: boolean) => {
    setSelectedAutoClassIds((prev) =>
      checked ? [...new Set([...prev, classId])] : prev.filter((id) => id !== classId)
    );
  };

  const selectedAutoRows = autoPreview.filter(
    (r) => r.canPromote && selectedAutoClassIds.includes(r.fromClassId)
  );
  const selectedAutoStudentTotal = selectedAutoRows.reduce(
    (sum, r) => sum + r.studentCount,
    0
  );

  const handleRunAutoPromotion = async () => {
    if (!selectedBranch || !selectedAutoRows.length) {
      alert("অন্তত একটি প্রমোশনযোগ্য শ্রেণি নির্বাচন করুন।");
      return;
    }

    // Order: Noorani highest -> lowest first, then Hifz (prevents double-promotion and Vercel timeouts)
    const orderedRows = [
      ...selectedAutoRows.filter((r) => r.category === 'noorani').reverse(),
      ...selectedAutoRows.filter((r) => r.category === 'hifz'),
    ];

    setAutoProcessing(true);
    setAutoProgressText('');
    const collectedResults: AutoPromotionResultItem[] = [];
    let totalPromoted = 0;

    try {
      const fromY = parseInt(academicYear, 10);
      const toY = parseInt(targetYear, 10);
      const chosenExam = autoExamId !== 'none' ? autoExamId : null;

      for (let i = 0; i < orderedRows.length; i++) {
        const row = orderedRows[i];
        setAutoProgressText(
          `প্রসেস হচ্ছে (${i + 1}/${orderedRows.length}): ${row.fromClassName} → ${row.targetClassName} (${row.studentCount} জন)...`
        );

        const res = await promoteDepartmentAuto(
          selectedBranch,
          fromY,
          toY,
          [row.fromClassId],
          chosenExam
        );
        collectedResults.push(...res.results);
        totalPromoted += res.totalPromoted;
      }

      setAutoResults(collectedResults);
      setShowAutoConfirm(false);
      window.dispatchEvent(new Event("academic-classes-updated"));
      alert(`সফলভাবে মোট ${totalPromoted} জন শিক্ষার্থীকে ${targetYear} সালে প্রমোশন/আপডেট করা হয়েছে!`);
      await refreshAutoPreview();
    } catch (e: any) {
      console.error(e);
      if (collectedResults.length > 0) {
        setAutoResults(collectedResults);
      }
      alert(
        `প্রমোশন আংশিক বা সম্পূর্ণ ব্যর্থ হয়েছে (${totalPromoted} জন সম্পন্ন): ` +
          (e?.message || "Unknown error")
      );
      await refreshAutoPreview();
    } finally {
      setAutoProgressText('');
      setAutoProcessing(false);
    }
  };

  const handleLoadResults = async () => {
    if (!selectedBranch || !fromClass || !examId) {
      alert("অনুগ্রহ করে শাখা, বর্তমান শ্রেণি এবং পরীক্ষা নির্বাচন করুন।");
      return;
    }

    setLoading(true);
    try {
      const list = await getPromotionList(fromClass, examId);
      setStudents(list);
    } catch (error: any) {
      console.error(error);
      alert("ফলাফল লোড করা যায়নি: " + (error?.message || "Unknown error"));
    }
    setLoading(false);
  };

  const handleManualToggle = (studentId: string, checked: boolean) => {
    setStudents((prev) =>
      recalculateSequentialRolls(
        prev.map((s) => {
          if (s.id !== studentId) return s;
          if (checked) {
            return {
              ...s,
              status: s.failed_subjects.length > 0 ? 'manual_passed' : 'passed',
              is_manual: s.failed_subjects.length > 0,
              manual_reason:
                s.failed_subjects.length > 0 ? 'পূর্ণ শ্রেণি প্রমোশন' : undefined,
            };
          }
          return {
            ...s,
            status: 'failed',
            is_manual: false,
            manual_reason: undefined,
          };
        })
      )
    );
  };

  const handleSelectAllStudents = (checked: boolean) => {
    setStudents((prev) =>
      recalculateSequentialRolls(
        prev.map((s) => {
          if (checked) {
            if (s.status === 'passed') return s;
            return {
              ...s,
              status: s.failed_subjects.length > 0 ? 'manual_passed' : 'passed',
              is_manual: s.failed_subjects.length > 0,
              manual_reason:
                s.failed_subjects.length > 0 ? 'পূর্ণ শ্রেণি প্রমোশন' : undefined,
            };
          }
          return {
            ...s,
            status: 'failed',
            is_manual: false,
            manual_reason: undefined,
          };
        })
      )
    );
  };

  const handlePromote = async () => {
    if (!toClass) {
      alert("অনুগ্রহ করে টার্গেট শ্রেণি (To Class) নির্বাচন করুন।");
      return;
    }

    setProcessing(true);
    try {
      const result = await promoteStudents(
        students,
        toClass,
        parseInt(targetYear, 10),
        fromClass,
        examId
      );
      if (result.success) {
        alert(result.message);
        setStudents([]);
        setShowConfirm(false);
        await refreshAutoPreview();
      } else {
        alert(result.message);
      }
    } catch (error: any) {
      console.error(error);
      alert("প্রমোশন ব্যর্থ হয়েছে: " + (error?.message || "Promotion failed"));
    }
    setProcessing(false);
  };

  const handleExportPDF = () => {
    const doc = new jsPDF();

    doc.setFontSize(18);
    doc.text("Rahima Jannat Madrasa", 105, 15, { align: "center" });
    doc.setFontSize(14);
    doc.text("Promotion List / Result Sheet", 105, 25, { align: "center" });

    doc.setFontSize(10);
    const fromClassName = classes.find((c) => c.id === fromClass)?.name || "";
    const toClassName = targetClasses.find((c) => c.id === toClass)?.name || "";
    const examName = exams.find((e) => e.id === examId)?.title || "";

    doc.text(`Branch: ${branches.find((b) => String(b.id) === selectedBranch)?.name}`, 14, 35);
    doc.text(`Exam: ${examName}`, 14, 40);
    doc.text(`Class: ${fromClassName} (${academicYear})  ->  ${toClassName} (${targetYear})`, 14, 45);
    doc.text(`Date: ${new Date().toLocaleDateString()}`, 14, 50);

    const tableColumn = ["ID", "Name", "Old Roll", "Marks", "Failed Subjects", "Status", "New Roll"];
    const tableRows = students.map((student) => [
      student.student_id,
      student.name_en,
      student.roll_no,
      student.total_marks,
      student.failed_subjects.join(', '),
      student.status === 'manual_passed' ? 'MANUAL PASS' : student.status.toUpperCase(),
      student.new_roll || '-',
    ]);

    autoTable(doc, {
      head: [tableColumn],
      body: tableRows,
      startY: 55,
      theme: 'grid',
      styles: { fontSize: 8 },
      headStyles: { fillColor: [22, 163, 74] },
    });

    doc.save(`promotion_list_${fromClassName}_${academicYear}.pdf`);
  };

  const nooraniRows = autoPreview.filter((r) => r.category === 'noorani');
  const hifzRows = autoPreview.filter((r) => r.category === 'hifz');
  const otherRows = autoPreview.filter((r) => r.category === 'other');
  const allPromotableNoorani = nooraniRows.filter((r) => r.canPromote);
  const allPromotableNooraniChecked =
    allPromotableNoorani.length > 0 &&
    allPromotableNoorani.every((r) => selectedAutoClassIds.includes(r.fromClassId));
  const allPromotableHifz = hifzRows.filter((r) => r.canPromote);
  const allPromotableHifzChecked =
    allPromotableHifz.length > 0 &&
    allPromotableHifz.every((r) => selectedAutoClassIds.includes(r.fromClassId));

  const toggleGroupSelection = (rows: AutoPromotionPreviewRow[], selectAll: boolean) => {
    const ids = rows.map((r) => r.fromClassId);
    setSelectedAutoClassIds((prev) =>
      selectAll
        ? [...new Set([...prev, ...ids])]
        : prev.filter((id) => !ids.includes(id))
    );
  };

  const selectedFromClassObj = classes.find((c) => c.id === fromClass);
  const selectedFromIsHifz = Boolean(
    selectedFromClassObj && isHifzDepartment(selectedFromClassObj.department)
  );

  return (
    <div className="p-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Student Promotion System (শ্রেণি প্রমোশন)</h1>
          <p className="text-sm text-gray-500 mt-1">
            নূরানী বিভাগের সম্পূর্ণ শ্রেণি পরবর্তী ক্লাসে ({targetYear}) প্রমোশন করুন। হিফজ বিভাগের শ্রেণি অপরিবর্তিত রেখে শুধুমাত্র শিক্ষাবর্ষ ({targetYear}) আপডেট হবে।
          </p>
        </div>
        <Link href="/dashboard/academic/promotion/history">
          <Button variant="outline" className="gap-2">
            <History className="w-4 h-4" />
            Promotion History
          </Button>
        </Link>
      </div>

      {/* Shared Branch & Year Selector */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">শাখা ও শিক্ষাবর্ষ নির্বাচন</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="space-y-2">
            <Label>Branch (শাখা)</Label>
            <Select value={selectedBranch} onValueChange={setSelectedBranch}>
              <SelectTrigger>
                <SelectValue placeholder="শাখা নির্বাচন করুন" />
              </SelectTrigger>
              <SelectContent>
                {branches.map((b) => (
                  <SelectItem key={b.id} value={String(b.id)}>
                    {b.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label>From Year (পূর্বের বছর)</Label>
            <Select value={academicYear} onValueChange={setAcademicYear}>
              <SelectTrigger>
                <SelectValue placeholder="Select Year" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="2025">2025</SelectItem>
                <SelectItem value="2026">2026</SelectItem>
                <SelectItem value="2027">2027</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label>Target Year (পরবর্তী বছর)</Label>
            <div className="flex h-10 w-full items-center rounded-md border border-input bg-muted px-3 py-2 text-sm font-semibold text-green-700">
              {targetYear}
            </div>
          </div>
        </CardContent>
      </Card>

      <Tabs defaultValue="auto" className="w-full">
        <TabsList className="grid w-full grid-cols-2 max-w-[540px]">
          <TabsTrigger value="auto" className="gap-2">
            <Sparkles className="w-4 h-4" /> অটো প্রমোশন (নূরানী ও হিফজ)
          </TabsTrigger>
          <TabsTrigger value="single" className="gap-2">
            <Users className="w-4 h-4" /> একক শ্রেণি প্রমোশন
          </TabsTrigger>
        </TabsList>

        {/* ── TAB 1: Automatic Full Noorani + Hifz Year-Only Promotion ── */}
        <TabsContent value="auto" className="space-y-6 mt-6">
          <Card>
            <CardHeader className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <CardTitle>স্বয়ংক্রিয় প্রমোশন ও শিক্ষাবর্ষ আপডেট ({academicYear} → {targetYear})</CardTitle>
                <CardDescription className="mt-1">
                  নূরানী বিভাগ: শিশু → প্রথম → দ্বিতীয় → তৃতীয় → চতুর্থ → পঞ্চম। হিফজ বিভাগ: শ্রেণি অপরিবর্তিত থাকবে, শুধুমাত্র শিক্ষাবর্ষ {targetYear} সালে আপডেট হবে।
                </CardDescription>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Select value={autoExamId} onValueChange={setAutoExamId} disabled={!selectedBranch}>
                  <SelectTrigger className="w-[220px]">
                    <SelectValue placeholder="পরীক্ষা (ঐচ্ছিক)" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">পরীক্ষা ছাড়া (সরাসরি প্রমোশন)</SelectItem>
                    {exams.map((e) => (
                      <SelectItem key={e.id} value={e.id}>
                        {e.title} (মেধা রোলসহ)
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button
                  variant="outline"
                  onClick={refreshAutoPreview}
                  disabled={!selectedBranch || autoLoading}
                  className="gap-2"
                >
                  {autoLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <RotateCw className="w-4 h-4" />}
                  রিফ্রেশ
                </Button>
              </div>
            </CardHeader>

            <CardContent className="space-y-6">
              {!selectedBranch ? (
                <div className="text-center py-12 text-gray-500 border border-dashed rounded-lg">
                  উপর থেকে একটি শাখা নির্বাচন করুন।
                </div>
              ) : autoLoading ? (
                <div className="flex justify-center items-center py-12 gap-2 text-green-700">
                  <Loader2 className="w-6 h-6 animate-spin" />
                  শ্রেণি ও শিক্ষার্থী তালিকা লোড হচ্ছে...
                </div>
              ) : (
                <>
                  {autoResults && autoResults.length > 0 && (
                    <div className="p-4 rounded-lg bg-green-50 border border-green-200 space-y-2">
                      <div className="flex items-center gap-2 text-green-800 font-bold">
                        <CheckCircle2 className="w-5 h-5" />
                        প্রমোশন সম্পন্ন হয়েছে!
                      </div>
                      <ul className="text-sm text-green-700 space-y-1 pl-6 list-disc">
                        {autoResults.map((res, idx) => (
                          <li key={idx}>
                            <strong>{res.fromClassName}</strong> → <strong>{res.toClassName} ({targetYear})</strong>: {res.promotedCount} জন
                            {res.yearOnly && ' (শুধুমাত্র শিক্ষাবর্ষ আপডেট হয়েছে, শ্রেণি অপরিবর্তিত)'}
                            {res.createdTargetClass && ' [নতুন শ্রেণি তৈরি হয়েছে]'}
                            {res.warning && <span className="text-amber-700 ml-2">[{res.warning}]</span>}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Noorani classes table */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="font-bold text-gray-800">নূরানী বিভাগ ({nooraniRows.length}টি শ্রেণি — পরবর্তী শ্রেণিতে প্রমোশন)</h3>
                      {allPromotableNoorani.length > 0 && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            toggleGroupSelection(allPromotableNoorani, !allPromotableNooraniChecked)
                          }
                        >
                          {allPromotableNooraniChecked ? "সব বাতিল করুন" : "নূরানী সব নির্বাচন করুন"}
                        </Button>
                      )}
                    </div>

                    <div className="rounded-md border overflow-x-auto">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead className="w-[50px]">
                              <Checkbox
                                checked={allPromotableNooraniChecked}
                                disabled={allPromotableNoorani.length === 0}
                                onCheckedChange={(checked) =>
                                  toggleGroupSelection(allPromotableNoorani, Boolean(checked))
                                }
                              />
                            </TableHead>
                            <TableHead>বর্তমান শ্রেণি ({academicYear})</TableHead>
                            <TableHead className="text-center">শিক্ষার্থী</TableHead>
                            <TableHead>পরবর্তী শ্রেণি ({targetYear})</TableHead>
                            <TableHead>অবস্থা</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {nooraniRows.length === 0 ? (
                            <TableRow>
                              <TableCell colSpan={5} className="text-center text-gray-400 py-6">
                                এই শাখায় {academicYear} সালের কোনো নূরানী শ্রেণি পাওয়া যায়নি।
                              </TableCell>
                            </TableRow>
                          ) : (
                            nooraniRows.map((row) => (
                              <TableRow
                                key={row.fromClassId}
                                className={
                                  row.canPromote && selectedAutoClassIds.includes(row.fromClassId)
                                    ? 'bg-green-50/60'
                                    : ''
                                }
                              >
                                <TableCell>
                                  <Checkbox
                                    checked={row.canPromote && selectedAutoClassIds.includes(row.fromClassId)}
                                    disabled={!row.canPromote}
                                    onCheckedChange={(checked) =>
                                      toggleAutoClass(row.fromClassId, Boolean(checked))
                                    }
                                  />
                                </TableCell>
                                <TableCell className="font-semibold">
                                  {row.fromClassName}
                                  <span className="ml-2 text-xs text-gray-500">({row.fromDepartment})</span>
                                </TableCell>
                                <TableCell className="text-center font-bold">{row.studentCount} জন</TableCell>
                                <TableCell>
                                  {row.targetClassName ? (
                                    <span className="inline-flex items-center gap-2 font-semibold text-green-700">
                                      <ArrowRight className="w-4 h-4" />
                                      {row.targetClassName} ({targetYear})
                                    </span>
                                  ) : (
                                    <span className="text-gray-400">—</span>
                                  )}
                                </TableCell>
                                <TableCell>
                                  {!row.canPromote ? (
                                    <span className="px-2 py-1 rounded-full text-xs font-medium bg-gray-100 text-gray-600">
                                      {row.skipReason || 'বাদ'}
                                    </span>
                                  ) : row.targetClassExists ? (
                                    <span className="px-2 py-1 rounded-full text-xs font-bold bg-green-100 text-green-800">
                                      বিদ্যমান শ্রেণি
                                    </span>
                                  ) : (
                                    <span className="px-2 py-1 rounded-full text-xs font-bold bg-blue-100 text-blue-800">
                                      স্বয়ংক্রিয়ভাবে তৈরি হবে
                                    </span>
                                  )}
                                </TableCell>
                              </TableRow>
                            ))
                          )}
                        </TableBody>
                      </Table>
                    </div>
                  </div>

                  {/* Hifz year-only rollover table */}
                  {hifzRows.length > 0 && (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <h3 className="font-bold text-blue-900 flex items-center gap-2">
                          <CalendarDays className="w-4 h-4 text-blue-600" />
                          হিফজুল কুরআন বিভাগ ({hifzRows.length}টি শাখা — একই শ্রেণিতে শুধু শিক্ষাবর্ষ {targetYear})
                        </h3>
                        {allPromotableHifz.length > 0 && (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              toggleGroupSelection(allPromotableHifz, !allPromotableHifzChecked)
                            }
                          >
                            {allPromotableHifzChecked ? "সব বাতিল করুন" : "হিফজ সব নির্বাচন করুন"}
                          </Button>
                        )}
                      </div>

                      <div className="rounded-md border border-blue-200 overflow-x-auto">
                        <Table>
                          <TableHeader className="bg-blue-50/70">
                            <TableRow>
                              <TableHead className="w-[50px]">
                                <Checkbox
                                  checked={allPromotableHifzChecked}
                                  disabled={allPromotableHifz.length === 0}
                                  onCheckedChange={(checked) =>
                                    toggleGroupSelection(allPromotableHifz, Boolean(checked))
                                  }
                                />
                              </TableHead>
                              <TableHead>বর্তমান শাখা ({academicYear})</TableHead>
                              <TableHead className="text-center">শিক্ষার্থী</TableHead>
                              <TableHead>নতুন শিক্ষাবর্ষ ({targetYear})</TableHead>
                              <TableHead>অবস্থা</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {hifzRows.map((row) => (
                              <TableRow
                                key={row.fromClassId}
                                className={
                                  row.canPromote && selectedAutoClassIds.includes(row.fromClassId)
                                    ? 'bg-blue-50/60'
                                    : ''
                                }
                              >
                                <TableCell>
                                  <Checkbox
                                    checked={row.canPromote && selectedAutoClassIds.includes(row.fromClassId)}
                                    disabled={!row.canPromote}
                                    onCheckedChange={(checked) =>
                                      toggleAutoClass(row.fromClassId, Boolean(checked))
                                    }
                                  />
                                </TableCell>
                                <TableCell className="font-semibold">
                                  {row.fromClassName}
                                  <span className="ml-2 text-xs text-gray-500">({row.fromDepartment})</span>
                                </TableCell>
                                <TableCell className="text-center font-bold">{row.studentCount} জন</TableCell>
                                <TableCell>
                                  <span className="inline-flex items-center gap-2 font-semibold text-blue-700">
                                    <ArrowRight className="w-4 h-4" />
                                    {row.targetClassName} ({targetYear} — শ্রেণি অপরিবর্তিত)
                                  </span>
                                </TableCell>
                                <TableCell>
                                  {!row.canPromote ? (
                                    <span className="px-2 py-1 rounded-full text-xs font-medium bg-gray-100 text-gray-600">
                                      {row.skipReason || 'বাদ'}
                                    </span>
                                  ) : row.targetClassExists ? (
                                    <span className="px-2 py-1 rounded-full text-xs font-bold bg-blue-100 text-blue-800">
                                      শুধু শিক্ষাবর্ষ আপডেট
                                    </span>
                                  ) : (
                                    <span className="px-2 py-1 rounded-full text-xs font-bold bg-indigo-100 text-indigo-800">
                                      নতুন শাখা তৈরি + বর্ষ আপডেট
                                    </span>
                                  )}
                                </TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </div>
                    </div>
                  )}

                  {/* Other classes info */}
                  {otherRows.some((r) => r.studentCount > 0) && (
                    <div className="p-4 rounded-lg bg-gray-50 border border-gray-200 text-sm text-gray-600">
                      <strong>অন্যান্য বিভাগ:</strong>{' '}
                      {otherRows
                        .filter((r) => r.studentCount > 0)
                        .map((r) => `${r.fromClassName} (${r.studentCount} জন)`)
                        .join(', ')}
                      {' '}— এগুলোর জন্য &ldquo;একক শ্রেণি প্রমোশন&rdquo; ট্যাব ব্যবহার করুন।
                    </div>
                  )}

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2 border-t">
                    <div className="text-sm text-gray-700">
                      নির্বাচিত: <strong>{selectedAutoRows.length}টি শ্রেণি</strong> | মোট শিক্ষার্থী:{' '}
                      <strong className="text-green-700">{selectedAutoStudentTotal} জন</strong>
                    </div>

                    <Dialog open={showAutoConfirm} onOpenChange={setShowAutoConfirm}>
                      <DialogTrigger asChild>
                        <Button
                          disabled={autoProcessing || selectedAutoRows.length === 0}
                          className="bg-green-600 hover:bg-green-700 gap-2"
                        >
                          <Sparkles className="w-4 h-4" />
                          নির্বাচিত সকল শ্রেণি {targetYear} সালে প্রমোশন করুন
                        </Button>
                      </DialogTrigger>
                      <DialogContent>
                        <DialogHeader>
                          <DialogTitle>প্রমোশন ও শিক্ষাবর্ষ আপডেট নিশ্চিত করুন</DialogTitle>
                          <DialogDescription>
                            মোট <strong>{selectedAutoStudentTotal} জন</strong> শিক্ষার্থীকে <strong>{academicYear}</strong> থেকে <strong>{targetYear}</strong> সালে আপডেট করা হবে। নূরানী শ্রেণি পরবর্তী ক্লাসে যাবে এবং হিফজ বিভাগের শুধুমাত্র শিক্ষাবর্ষ পরিবর্তন হবে (শ্রেণি, বিভাগ ও রোল অপরিবর্তিত থাকবে)।
                          </DialogDescription>
                        </DialogHeader>
                        <ul className="space-y-2 py-2 text-sm max-h-64 overflow-y-auto">
                          {selectedAutoRows.map((r) => (
                            <li
                              key={r.fromClassId}
                              className={`flex items-center justify-between p-2 rounded border ${
                                r.yearOnly
                                  ? 'bg-blue-50 border-blue-100'
                                  : 'bg-green-50 border-green-100'
                              }`}
                            >
                              <span>
                                <strong>{r.fromClassName}</strong> → <strong>{r.targetClassName} ({targetYear})</strong>
                                {r.yearOnly && (
                                  <span className="ml-2 text-xs text-blue-700">[শুধু শিক্ষাবর্ষ]</span>
                                )}
                                {!r.targetClassExists && (
                                  <span className="ml-2 text-xs text-indigo-700">[নতুন তৈরি হবে]</span>
                                )}
                              </span>
                              <span className={`font-bold ${r.yearOnly ? 'text-blue-800' : 'text-green-800'}`}>
                                {r.studentCount} জন
                              </span>
                            </li>
                          ))}
                        </ul>
                        <div className="flex items-center gap-2 p-3 bg-yellow-50 text-yellow-800 rounded-md text-sm">
                          <AlertTriangle className="w-4 h-4 flex-shrink-0" />
                          এই পদক্ষেপটি স্থায়ীভাবে শিক্ষার্থীদের শ্রেণি ও শিক্ষাবর্ষ আপডেট করবে।
                        </div>
                        {autoProgressText && (
                          <div className="flex items-center gap-2 p-3 bg-blue-50 text-blue-800 rounded-md text-sm font-medium">
                            <Loader2 className="w-4 h-4 animate-spin flex-shrink-0" />
                            {autoProgressText}
                          </div>
                        )}
                        <DialogFooter>
                          <Button variant="outline" disabled={autoProcessing} onClick={() => setShowAutoConfirm(false)}>
                            বাতিল
                          </Button>
                          <Button
                            onClick={handleRunAutoPromotion}
                            disabled={autoProcessing}
                            className="bg-green-600 hover:bg-green-700"
                          >
                            {autoProcessing && <Loader2 className="w-4 h-4 animate-spin mr-2" />}
                            নিশ্চিত করুন ও প্রমোশন করুন
                          </Button>
                        </DialogFooter>
                      </DialogContent>
                    </Dialog>
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ── TAB 2: Single-Class Exam-Based Promotion ── */}
        <TabsContent value="single" className="space-y-6 mt-6">
          <Card>
            <CardHeader>
              <CardTitle>একক শ্রেণি প্রমোশন ({academicYear} → {targetYear})</CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="space-y-2">
                <Label>Exam (পরীক্ষা)</Label>
                <Select value={examId} onValueChange={setExamId} disabled={!selectedBranch}>
                  <SelectTrigger>
                    <SelectValue placeholder="পরীক্ষা নির্বাচন করুন" />
                  </SelectTrigger>
                  <SelectContent>
                    {exams.map((e) => (
                      <SelectItem key={e.id} value={e.id}>
                        {e.title}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label>From Class (বর্তমান শ্রেণি)</Label>
                <Select value={fromClass} onValueChange={setFromClass} disabled={!selectedBranch}>
                  <SelectTrigger>
                    <SelectValue placeholder="শ্রেণি নির্বাচন করুন" />
                  </SelectTrigger>
                  <SelectContent>
                    {classes.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name}
                        {c.department ? ` (${c.department.trim()})` : ''}
                        {isHifzDepartment(c.department) ? ' — শুধু শিক্ষাবর্ষ' : ''}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label>To Class (পরবর্তী শ্রেণি - {targetYear})</Label>
                <Select value={toClass} onValueChange={setToClass} disabled={!selectedBranch}>
                  <SelectTrigger>
                    <SelectValue placeholder="পরবর্তী শ্রেণি নির্বাচন করুন" />
                  </SelectTrigger>
                  <SelectContent>
                    {targetClasses.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name}
                        {c.department ? ` (${c.department.trim()})` : ''}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {selectedFromIsHifz && (
                <div className="col-span-1 md:col-span-3 p-3 rounded-md bg-blue-50 border border-blue-200 text-blue-800 text-sm">
                  হিফজ বিভাগের শিক্ষার্থীদের শুধুমাত্র শিক্ষাবর্ষ {targetYear} সালে আপডেট হবে; শ্রেণি, বিভাগ ও রোল অপরিবর্তিত থাকবে। ({targetYear} সালের একই শাখা তৈরি না থাকলে উপরের &ldquo;অটো প্রমোশন (নূরানী ও হিফজ)&rdquo; ট্যাব ব্যবহার করুন।)
                </div>
              )}

              <div className="col-span-1 md:col-span-3 flex justify-end gap-2">
                <Button
                  onClick={handleLoadResults}
                  disabled={loading || !selectedBranch || !fromClass || !examId}
                  className="gap-2"
                >
                  {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <RotateCw className="w-4 h-4" />}
                  Process Results
                </Button>
              </div>
            </CardContent>
          </Card>

          {students.length > 0 && (
            <Card>
              <CardHeader className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <CardTitle>Result Preview ({promotedCount} Selected / {students.length} Total)</CardTitle>

                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="outline"
                    onClick={() => handleSelectAllStudents(promotedCount < students.length)}
                  >
                    {promotedCount < students.length ? "সম্পূর্ণ শ্রেণি সিলেক্ট করুন" : "সব আনসিলেক্ট করুন"}
                  </Button>

                  <Button variant="outline" onClick={handleExportPDF} title="Download Report">
                    <Download className="w-4 h-4 mr-2" /> Download Report
                  </Button>

                  <Dialog open={showConfirm} onOpenChange={setShowConfirm}>
                    <DialogTrigger asChild>
                      <Button
                        disabled={processing || !toClass || promotedCount === 0}
                        className="bg-green-600 hover:bg-green-700 gap-2"
                      >
                        <Save className="w-4 h-4" />
                        Proceed to Promotion
                      </Button>
                    </DialogTrigger>
                    <DialogContent>
                      <DialogHeader>
                        <DialogTitle>Confirm Promotion</DialogTitle>
                        <DialogDescription>
                          You are about to promote <strong>{promotedCount}</strong> students from
                          <strong> {classes.find((c) => c.id === fromClass)?.name} ({academicYear})</strong> to
                          <strong> {targetClasses.find((c) => c.id === toClass)?.name} ({targetYear})</strong>.
                        </DialogDescription>
                      </DialogHeader>
                      <div className="py-4">
                        <div className="flex items-center gap-2 p-3 bg-yellow-50 text-yellow-800 rounded-md text-sm">
                          <AlertTriangle className="w-4 h-4" />
                          This action will update student records permanently.
                        </div>
                      </div>
                      <DialogFooter>
                        <Button variant="outline" onClick={() => setShowConfirm(false)}>
                          Cancel
                        </Button>
                        <Button
                          onClick={handlePromote}
                          disabled={processing}
                          className="bg-green-600 hover:bg-green-700"
                        >
                          {processing ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
                          Confirm Promotion
                        </Button>
                      </DialogFooter>
                    </DialogContent>
                  </Dialog>
                </div>
              </CardHeader>
              <CardContent>
                <div className="rounded-md border overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-[50px]">
                          <Checkbox
                            checked={students.length > 0 && promotedCount === students.length}
                            onCheckedChange={(checked) => handleSelectAllStudents(Boolean(checked))}
                          />
                        </TableHead>
                        <TableHead>ID</TableHead>
                        <TableHead>Name</TableHead>
                        <TableHead>Current Roll</TableHead>
                        <TableHead>Total Marks</TableHead>
                        <TableHead>Failed Subjects</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead className="text-right">New Roll</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {students.map((student) => (
                        <TableRow
                          key={student.id}
                          className={
                            student.status === 'failed'
                              ? 'bg-red-50'
                              : student.status === 'manual_passed'
                              ? 'bg-yellow-50'
                              : ''
                          }
                        >
                          <TableCell>
                            <Checkbox
                              checked={student.status === 'passed' || student.status === 'manual_passed'}
                              onCheckedChange={(checked) =>
                                handleManualToggle(student.id, Boolean(checked))
                              }
                            />
                          </TableCell>
                          <TableCell className="font-medium">{student.student_id}</TableCell>
                          <TableCell>{student.name_bn || student.name_en}</TableCell>
                          <TableCell>{student.roll_no}</TableCell>
                          <TableCell>{student.total_marks}</TableCell>
                          <TableCell className="text-red-500 text-xs">
                            {student.failed_subjects.join(', ')}
                          </TableCell>
                          <TableCell>
                            <span
                              className={`px-2 py-1 rounded-full text-xs font-bold ${
                                student.status === 'passed'
                                  ? 'bg-green-100 text-green-800'
                                  : student.status === 'manual_passed'
                                  ? 'bg-yellow-100 text-yellow-800'
                                  : 'bg-red-100 text-red-800'
                              }`}
                            >
                              {student.status === 'manual_passed'
                                ? 'MANUAL PASS'
                                : student.status.toUpperCase()}
                            </span>
                          </TableCell>
                          <TableCell className="text-right font-bold text-lg text-blue-600">
                            {student.new_roll || '-'}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
