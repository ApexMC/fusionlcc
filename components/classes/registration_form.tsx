"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import limitlessLogo from "@/public/images/logos/limitless_logo.png";
import { requestEnrollment } from "@/app/actions/enrollments";
import ManageAthleteCard from "@/components/account/athletes/manage_athlete";
import { SmartSelect } from "@/components/ui/smart-select";
import { formatMonthlyPrice } from "@/lib/classes/price";
import { BLOCKED_ENROLLMENT_MESSAGE } from "@/lib/enrollments";

const ADD_ATHLETE_VALUE = "__add_athlete__";

type ScheduleOption = {
  scheduleId: string;
  classId: string | null;
  scheduleLabel: string;
  /** Null when availability could not be checked. */
  isFull: boolean | null;
}

type ClassOption = {
  classId: string;
  className: string;
  price: number | null;
}

const labelClassName = "text-sm font-medium text-zinc-800 dark:text-zinc-200";
// 16px text on phones, or iOS zooms the page when a field is focused.
const selectClassName =
  "mt-2 min-h-11 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-base text-zinc-900 outline-none focus:ring-2 focus:ring-purple-500 disabled:opacity-60 sm:text-sm dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-50";

export default function RegistrationForm({
  classId,
  classes,
  schedules: scheduleOptions,
  blockedEnrollmentAthleteIds,
  athletes,
}: {
  athletes: Array<{ athlete_id: string; first_name: string; last_name: string }>;
  classId?: string;
  classes: ClassOption[];
  schedules: ScheduleOption[];
  blockedEnrollmentAthleteIds: string[];
}) {
  const [status, setStatus] = useState<"idle" | "sending" | "success" | "error">("idle");
  const [message, setMessage] = useState("");
  const [selectedAthleteId, setSelectedAthleteId] = useState(athletes[0]?.athlete_id ?? "");
  const [addAthleteOpen, setAddAthleteOpen] = useState(false);
  const [selectedClassId, setSelectedClassId] = useState<string>(
    classId ?? classes[0]?.classId ?? ""
  );
  // The page renders schedules on the server, so the first time is known
  // immediately instead of after a second request from the browser.
  const [selectedScheduleId, setSelectedScheduleId] = useState(
    () =>
      scheduleOptions.find((option) => option.classId === selectedClassId)
        ?.scheduleId ?? ""
  );
  const selectedAthleteHasBlockedEnrollment =
    blockedEnrollmentAthleteIds.includes(selectedAthleteId);
  // Submitting refreshes this page, which blocks the athlete just registered.
  // Keep showing the result of that request instead of the blocked notice.
  const showBlockedNotice =
    selectedAthleteHasBlockedEnrollment && status !== "sending" && status !== "success";
  const displayedMessage = showBlockedNotice ? BLOCKED_ENROLLMENT_MESSAGE : message;
  const displayedStatus = showBlockedNotice ? "error" : status;

  const selectedClassSchedules = scheduleOptions.filter(
    (option) => option.classId === String(selectedClassId)
  );
  const selectedClassOption = classes.find(
    (option) => option.classId === selectedClassId
  );
  const selectedScheduleOption = selectedClassSchedules.find(
    (option) => option.scheduleId === selectedScheduleId
  );
  const isFull = selectedScheduleOption?.isFull ?? null;
  const hasOpenTime = selectedClassSchedules.some(
    (option) => option.isFull === false
  );

  function clearResult() {
    setStatus("idle");
    setMessage("");
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();

    if (selectedAthleteHasBlockedEnrollment) {
      return;
    }

    setStatus("sending");
    setMessage("");

    try {
      const selectedClass = classes.find(
        (option) => option.classId === selectedClassId
      );
      const selectedSchedule = scheduleOptions.find(
        (option) => option.scheduleId === selectedScheduleId
      );
      const selectedAthlete = athletes.find(
        (athlete) => athlete.athlete_id === selectedAthleteId
      );

      if (!selectedAthlete || !selectedClass || !selectedSchedule) {
        throw new Error("Please choose an athlete, class, and class time.");
      }

      const enrollmentResult = await requestEnrollment({
        athleteId: String(selectedAthlete.athlete_id),
        classId: selectedClass.classId,
        scheduleId: selectedSchedule.scheduleId,
      });

      if (!enrollmentResult.ok) {
        throw new Error(enrollmentResult.message);
      }

      setStatus("success");
      // Says so when the class is full and the request was waitlisted.
      setMessage(enrollmentResult.message);

    } catch (err: unknown) {
      setStatus("error");
      setMessage(err instanceof Error ? err.message : "Something went wrong. Please try again.");
    }
  }

  return (
    <>
    <form
        onSubmit={onSubmit}
        className="festive-card mt-10 w-full space-y-5 rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-950">
        <Image
          src={limitlessLogo}
          alt="Register"
          loading="eager"
          width={125}
          className="h-auto mx-auto"
        />
        <div className="mt-4 mb-8 mx-auto flex justify-center" aria-hidden="true">
            <div className="h-1.5 w-full max-w-sm rounded-full bg-linear-to-r from-purple-600 to-purple-600" />
        </div>
        <div className="grid gap-5 md:grid-cols-3">
            <div>
                <label htmlFor="registration-athlete" className={labelClassName}>
                    Athlete Name
                </label>
                <SmartSelect
                    id="registration-athlete"
                    name="childName"
                    value={selectedAthleteId}
                    onValueChange={(value) => {
                      if (value === ADD_ATHLETE_VALUE) {
                        setAddAthleteOpen(true);
                        return;
                      }

                      setSelectedAthleteId(value);
                      // The last result was about the previous athlete.
                      clearResult();
                    }}
                    options={[
                      { value: "", label: "Select athlete", disabled: true },
                      ...(athletes ?? []).map((athlete) => ({
                        value: athlete.athlete_id,
                        label: `${athlete.first_name} ${athlete.last_name}`,
                      })),
                      { value: ADD_ATHLETE_VALUE, label: "+ Add Athlete" },
                    ]}
                    searchPlaceholder="Search athletes..."
                    required
                    className={selectClassName}
                />
            </div>

            <div>
                <label htmlFor="registration-class" className={labelClassName}>
                    Requested Class
                </label>
                <SmartSelect
                    id="registration-class"
                    className={selectClassName}
                    name="requestedClass"
                    onValueChange={(nextClassId) => {
                        const nextSchedule = scheduleOptions.find(
                            (option) => option.classId === nextClassId
                        );

                        setSelectedClassId(nextClassId);
                        setSelectedScheduleId(nextSchedule?.scheduleId ?? "");
                        clearResult();
                    }}
                    value={selectedClassId}
                    options={
                      classes.length
                        ? classes.map((option) => ({
                            value: option.classId,
                            label: option.className,
                          }))
                        : [{ value: "", label: "No classes available" }]
                    }
                    searchPlaceholder="Search classes..."
                    required
                />
            </div>

            <div>
                <label htmlFor="registration-time" className={labelClassName}>
                    Selected Time
                </label>
                <SmartSelect
                    id="registration-time"
                    className={selectClassName}
                    name="selectedTime"
                    onValueChange={(nextScheduleId) => {
                        setSelectedScheduleId(nextScheduleId);
                        clearResult();
                    }}
                    value={selectedScheduleId}
                    options={
                      selectedClassSchedules.length
                        ? selectedClassSchedules.map((option) => ({
                            value: option.scheduleId,
                            label: option.isFull
                              ? `${option.scheduleLabel} (Full)`
                              : option.scheduleLabel,
                          }))
                        : [{ value: "", label: "No times available" }]
                    }
                    searchPlaceholder="Search times..."
                    required
                    disabled={!selectedClassSchedules.length}
                />
            </div>
        </div>

        {selectedClassOption && selectedScheduleOption ? (
          <section
            aria-label="What you're requesting"
            aria-live="polite"
            className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 text-sm text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300"
          >
            <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
              <div className="min-w-0">
                <p className="text-base font-semibold text-zinc-900 dark:text-zinc-50">
                  {selectedClassOption.className}
                </p>
                <p>{selectedScheduleOption.scheduleLabel}</p>
              </div>
              <p className="shrink-0">
                {selectedClassOption.price ? (
                  <>
                    <span className="text-xl font-bold text-zinc-900 dark:text-zinc-50">
                      {formatMonthlyPrice(selectedClassOption.price)}
                    </span>{" "}
                    per month
                  </>
                ) : (
                  <span className="font-semibold">Contact us for pricing</span>
                )}
              </p>
            </div>

            {isFull ? (
              <p className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-amber-900 dark:text-amber-200">
                <span className="font-semibold">This time is full.</span> You can
                still send a request to join the waitlist
                {hasOpenTime ? ", or choose another time that has space" : ""}.
              </p>
            ) : isFull === false ? (
              <p className="mt-3 font-medium text-emerald-700 dark:text-emerald-400">
                This time has space.
              </p>
            ) : null}

            <p className="mt-3">
              You won&apos;t be charged now. Our staff reviews your request
              first, then you pay from your account. Families with more than one
              athlete, and cheer athletes, may pay less:{" "}
              <Link
                href="/classes#multi-athlete-discounts"
                className="font-medium text-purple-600 underline underline-offset-2 hover:text-purple-700 dark:text-purple-400"
              >
                see discounts
              </Link>
              .
            </p>
          </section>
        ) : null}

        <div className="flex flex-col gap-3 items-center justify-center">
            <button
                type="submit"
                disabled={status === "sending" || selectedAthleteHasBlockedEnrollment}
                className="mt-4 inline-flex min-h-11 items-center justify-center mx-auto rounded-lg bg-purple-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-purple-700 disabled:opacity-60 dark:text-white dark:hover:bg-purple-700"
                >
                {status === "sending"
                  ? "Sending..."
                  : isFull
                    ? "Join Waitlist"
                    : "Request Enrollment"}
            </button>

            {displayedMessage ? (
            <p
                aria-live="polite"
                className={`text-center text-sm ${
                displayedStatus === "success"
                    ? "text-emerald-600 dark:text-emerald-400"
                    : displayedStatus === "error"
                    ? "text-red-600 dark:text-red-400"
                    : "text-zinc-600 dark:text-zinc-400"
                }`}
            >
                {displayedMessage}
            </p>
            ) : null}
        </div>
    </form>
      <ManageAthleteCard
        icon="+ Add Athlete"
        open={addAthleteOpen}
        onOpenChange={setAddAthleteOpen}
        showTrigger={false}
      />
    </>
  );
}
