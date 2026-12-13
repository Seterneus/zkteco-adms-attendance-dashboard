import { NextResponse } from "next/server";

export function validateEmployee(value: { employeeCode: string; name: string; branchId: string; email: string }) {
  if (value.employeeCode.length < 1 || value.employeeCode.length > 40) return "رقم الموظف مطلوب وبحد أقصى 40 حرفًا.";
  if (value.name.length < 2 || value.name.length > 120) return "اسم الموظف مطلوب، من حرفين إلى 120 حرفًا.";
  if (!value.branchId) return "اختر فرع الموظف.";
  if (value.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.email)) return "صيغة البريد الإلكتروني غير صحيحة.";
  return null;
}

export function employeeError(error: unknown) {
  const message = error instanceof Error ? error.message : "تعذر حفظ بيانات الموظف.";
  return NextResponse.json({ error: message.includes("UNIQUE") ? "رقم الموظف مستخدم بالفعل في هذه الشركة." : message }, { status: message.includes("UNIQUE") ? 409 : 503 });
}
