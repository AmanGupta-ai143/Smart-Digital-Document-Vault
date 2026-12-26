import {
  GraduationCap, Briefcase, Wallet, Award, Home as HomeIcon, HeartPulse,
  FolderOpen, FileText, ImageIcon,
} from "lucide-react";

export const CATEGORY_META = {
  Education: { icon: GraduationCap, color: "text-blue-700", bg: "bg-blue-50" },
  Career: { icon: Briefcase, color: "text-teal-700 dark:text-teal-300", bg: "bg-teal-50 dark:bg-teal-950/40" },
  Finance: { icon: Wallet, color: "text-amber-700 dark:text-amber-300", bg: "bg-amber-50 dark:bg-amber-950/40" },
  Certificates: { icon: Award, color: "text-violet-700", bg: "bg-violet-50" },
  Personal: { icon: HomeIcon, color: "text-rose-700 dark:text-rose-300", bg: "bg-rose-50 dark:bg-rose-950/40" },
  Health: { icon: HeartPulse, color: "text-emerald-700", bg: "bg-emerald-50" },
  Other: { icon: FolderOpen, color: "text-slate-600 dark:text-neutral-300", bg: "bg-slate-100 dark:bg-neutral-900" },
};

export const DOC_CATEGORIES = Object.keys(CATEGORY_META);
export const CONTACT_CATEGORIES = ["Family", "Friends", "Emergency", "College", "Work", "Doctor", "Other"];
export const FILE_ICON = { pdf: FileText, docx: FileText, txt: FileText, jpg: ImageIcon, png: ImageIcon };
