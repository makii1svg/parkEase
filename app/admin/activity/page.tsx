import { connection } from "next/server";
import { redirect } from "next/navigation";
import { requireRole } from "../../../lib/auth";

export default async function AdminActivityRedirect() {
  await connection();
  await requireRole("admin");
  redirect("/admin/logs");
}
