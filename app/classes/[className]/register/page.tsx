import RegistrationForm from "@/components/classes/registration_form";
import { notFound } from "next/navigation";
import { getAccountSession } from "@/lib/account/auth";
import { getFullScheduleIds } from "@/lib/account/capacity";
import { redirectToLogin } from "@/lib/login-redirect";
import { getClassRegistrationRequestData } from "@/lib/account/data";
import { getPublicClassBySlug } from "@/lib/classes/data";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Register for Classes",
  robots: { index: false, follow: false },
};

export default async function Register({
  params,
}: {
  params: Promise<{className : string }>;
}) {
  const session = await getAccountSession();
  if (!session) {
    return redirectToLogin();
  }

  const { className } = await params;
  const [classData, requestData] = await Promise.all([
    getPublicClassBySlug(className),
    getClassRegistrationRequestData(session.primaryUserId ?? session.userId),
  ]);
  if (!classData) return notFound();

  // Requests still work without this: a full class goes to the waitlist.
  const fullScheduleIds = await getFullScheduleIds(
    classData.allSchedules.map((schedule) => schedule.scheduleId)
  ).catch((error: unknown) => {
    console.error("Class availability could not be loaded", error);
    return null;
  });

  return (
    <div className="flex flex-col flex-1 items-center justify-start bg-zinc-100 dark:bg-zinc-900 font-sans">
      <main className="flex flex-1 min-h-[50vh] w-full max-w-3xl flex-col items-center py-10 px-4 sm:py-16 sm:px-16 justify-center bg-zinc-100 dark:bg-zinc-900">
        <h1 className="text-4xl font-bold text-zinc-800 dark:text-zinc-200 mb-4 text-center">
          Register for Classes
        </h1>
        <RegistrationForm
          classId={classData.classRecord.classId}
          classes={classData.classes.map((classRecord) => ({
            classId: classRecord.classId,
            className: classRecord.className,
            price: classRecord.price,
          }))}
          schedules={classData.allSchedules.map((schedule) => ({
            scheduleId: schedule.scheduleId,
            classId: schedule.classId,
            scheduleLabel: schedule.scheduleLabel,
            isFull: fullScheduleIds
              ? fullScheduleIds.has(schedule.scheduleId)
              : null,
          }))}
          athletes={requestData.athletes}
          blockedEnrollmentAthleteIds={requestData.blockedEnrollmentAthleteIds}
        />
      </main>
    </div>
  );
}
