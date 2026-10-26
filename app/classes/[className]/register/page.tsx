import RegistrationForm from "@/components/classes/registration_form";
import { notFound } from "next/navigation";
import { getAccountSession, getParentForUser } from "@/lib/account/auth";
import { redirect } from "next/navigation";
import { getClassRegistrationRequestData } from "@/lib/account/data";
import { getPublicClassBySlug } from "@/lib/classes/data";

export default async function Register({
  params,
}: {
  params: Promise<{className : string }>;
}) {
  const session = await getAccountSession();
  if (!session) {
      redirect("/login")
  }

  const { className } = await params;
  const [classData, requestData, parent] = await Promise.all([
    getPublicClassBySlug(className),
    getClassRegistrationRequestData(session.primaryUserId ?? session.userId),
    getParentForUser(session.primaryUserId ?? session.userId),
  ]);
  if (!classData) return notFound();

  return (
    <div className="flex flex-col flex-1 items-center justify-start bg-zinc-100 dark:bg-zinc-900 font-sans">
      <main className="flex flex-1 min-h-[50vh] w-full max-w-3xl flex-col items-center py-16 px-16 justify-center bg-zinc-100 dark:bg-zinc-900">
        <h1 className="text-4xl font-bold text-zinc-800 dark:text-zinc-200 mb-4 text-center">
          Register for Classes
        </h1>
        <RegistrationForm
          classId={classData.classRecord.classId}
          classes={classData.classes.map((classRecord) => ({
            classId: classRecord.classId,
            className: classRecord.className,
          }))}
          athletes={requestData.athletes}
          parent={parent}
          blockedEnrollmentAthleteIds={requestData.blockedEnrollmentAthleteIds}
        />
      </main>
    </div>
  );
}
