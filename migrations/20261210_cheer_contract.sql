-- Editable cheer contract with published versions and signature records.
--
-- Every statement is idempotent so this file can be re-run safely. The app
-- reads these tables with the service-role client and falls back to the
-- built-in contract text (no editing, no signature details) until this runs.
-- Row level security is enabled with no policies, so only the service role
-- can read or write the new tables.

-- One row per contract version. At most one draft exists at a time, and the
-- published version with the highest number is the contract in use.
create table if not exists public."CheerContractVersions" (
  version_id uuid primary key default gen_random_uuid(),
  version_number integer not null unique check (version_number > 0),
  status text not null default 'draft' check (status in ('draft', 'published')),
  content jsonb not null,
  -- True when publishing this version asked every family to sign again.
  requires_signature boolean not null default false,
  change_summary text check (change_summary is null or char_length(change_summary) <= 500),
  -- Goes up on every draft save so two people cannot overwrite each other.
  revision integer not null default 1,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_by uuid,
  updated_at timestamptz not null default now(),
  published_by uuid,
  published_at timestamptz
);
create unique index if not exists cheer_contract_one_draft_idx
  on public."CheerContractVersions" (status) where status = 'draft';
alter table public."CheerContractVersions" enable row level security;

-- Published versions are what families signed, so they can never change.
create or replace function public.protect_published_cheer_contract()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.status = 'published' then
    raise exception 'Published cheer contract versions cannot be changed or deleted.';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;
drop trigger if exists protect_published_cheer_contract on public."CheerContractVersions";
create trigger protect_published_cheer_contract
  before update or delete on public."CheerContractVersions"
  for each row execute function public.protect_published_cheer_contract();

-- Who signed which version, and when. signer_name and signed_at are null for
-- contracts signed before these details were recorded.
create table if not exists public."CheerContractSignatures" (
  signature_id uuid primary key default gen_random_uuid(),
  enrollment_id text not null,
  version_id uuid not null references public."CheerContractVersions" (version_id) on delete restrict,
  signer_user_id uuid,
  signer_name text,
  signed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (enrollment_id, version_id)
);
create index if not exists cheer_contract_signatures_version_idx
  on public."CheerContractSignatures" (version_id);
alter table public."CheerContractSignatures" enable row level security;

-- Publishes a draft. When families must sign again, this also clears
-- contract_signed, which checkout requires. contract_signed therefore always
-- means "has signed the contract now in force"; CheerContractSignatures keeps
-- the history. Returns the number of enrollments that must sign again.
create or replace function public.publish_cheer_contract(
  p_version_id uuid,
  p_revision integer,
  p_requires_signature boolean,
  p_change_summary text,
  p_actor uuid
)
returns integer
language plpgsql
set search_path = ''
as $$
declare
  v_reset integer := 0;
begin
  -- Wait for signatures in progress; see sign_cheer_contract.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('cheer_contract'));

  update public."CheerContractVersions"
  set status = 'published',
      requires_signature = p_requires_signature,
      change_summary = nullif(pg_catalog.btrim(p_change_summary), ''),
      updated_by = p_actor,
      updated_at = pg_catalog.now(),
      published_by = p_actor,
      published_at = pg_catalog.now()
  where version_id = p_version_id
    and status = 'draft'
    and revision = p_revision;

  if not found then
    return -1;
  end if;

  if p_requires_signature then
    select pg_catalog.count(*) into v_reset
    from public."CheerEnrollments"
    where contract_signed is true
      and pg_catalog.lower(pg_catalog.btrim(status::text)) in ('approved', 'active');

    update public."CheerEnrollments"
    set contract_signed = false
    where contract_signed is true;
  end if;

  return v_reset;
end;
$$;

-- Signs the contract in use for one enrollment. Returns 'signed', 'outdated'
-- when a newer version was published while the family was reading, or
-- 'unavailable' when the enrollment is not approved or active.
create or replace function public.sign_cheer_contract(
  p_enrollment_id text,
  p_version_id uuid,
  p_signer_user_id uuid,
  p_signer_name text
)
returns text
language plpgsql
set search_path = ''
as $$
declare
  v_current uuid;
begin
  -- Families can sign at the same time, but not while a version is published.
  perform pg_catalog.pg_advisory_xact_lock_shared(pg_catalog.hashtext('cheer_contract'));

  select version_id into v_current
  from public."CheerContractVersions"
  where status = 'published'
  order by version_number desc
  limit 1;

  if v_current is distinct from p_version_id then
    return 'outdated';
  end if;

  update public."CheerEnrollments"
  set contract_signed = true
  where enrollment_id::text = p_enrollment_id
    and pg_catalog.lower(pg_catalog.btrim(status::text)) in ('approved', 'active');

  if not found then
    return 'unavailable';
  end if;

  insert into public."CheerContractSignatures"
    (enrollment_id, version_id, signer_user_id, signer_name, signed_at)
  values
    (p_enrollment_id, p_version_id, p_signer_user_id, p_signer_name, pg_catalog.now())
  on conflict (enrollment_id, version_id) do update
  set signer_user_id = excluded.signer_user_id,
      signer_name = excluded.signer_name,
      signed_at = excluded.signed_at;

  return 'signed';
end;
$$;

-- Functions in the public schema are callable through the API by default.
revoke all on function public.publish_cheer_contract(uuid, integer, boolean, text, uuid) from public, anon, authenticated;
revoke all on function public.sign_cheer_contract(text, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.publish_cheer_contract(uuid, integer, boolean, text, uuid) to service_role;
grant execute on function public.sign_cheer_contract(text, uuid, uuid, text) to service_role;

-- Version 1: the original contract text (lib/cheer/default-contract.ts).
insert into public."CheerContractVersions" (version_number, status, requires_signature, change_summary, content)
select 1, 'published', true, 'Original contract', $contract${
  "title": "Limitless Cheer Co.",
  "subtitle": "2026-2027 Season Contract",
  "sections": [
    {
      "id": "vision",
      "title": "Vision & Goals",
      "blocks": [
        {
          "id": "vision-1",
          "type": "paragraph",
          "text": "Our program works to build athletes who are strong and confident by progressing their abilities in a positive and encouraging environment. We strive to build athletes with positive character and will work to help build quality core values through our love for the sport of competitive cheer.",
          "bold": false
        }
      ]
    },
    {
      "id": "about",
      "title": "About Us",
      "blocks": [
        {
          "id": "about-1",
          "type": "paragraph",
          "text": "Welcome to year two of Limitless Cheer Co! We are so extremely excited to be here and cannot thank you enough for choosing us and trusting us with your children. Athletes of all skill levels are welcome and will have a spot on a team!",
          "bold": false
        }
      ]
    },
    {
      "id": "staff",
      "title": "Meet the Staff",
      "blocks": [
        {
          "id": "staff-1",
          "type": "profiles",
          "entries": [
            {
              "label": "Kelsey Ramsey - Owner/Coach",
              "text": "Kelsey’s cheer background extends back 15 years, when she began cheering in elementary school. She began gymnastics at the age of 5 and joined Fusion at the age of 13. She was trained by Fusion staff at the age of 16 and worked as a gymnastics instructor for 2 years. Before owning Limitless, she coached junior high cheer at Tell City."
            },
            {
              "label": "Hannah Myler - Coach",
              "text": "Hannah has been with Fusion for 16 years. She began as a student at the age of 7 and later became a junior coach. After high school, she stayed with the gym and has coached both gymnastics and cheer. She is very educated in stunting, tumbling, and routine formations."
            },
            {
              "label": "Kayla Parker - Coach",
              "text": "Kayla’s cheer background extends back to a very young age. She began tumbling with Fusion in 2014 and later joined the competitive cheer team. Later, she came back to coach. Kayla is an expert in stunting, routine counts, and routine formations."
            },
            {
              "label": "Cami Boling - Coach",
              "text": "Cami began cheer and gymnastics at a young age. She has been with the gym for over 10 years and has participated as both a gymnast and a competitive cheerleader. Cami is very knowledgeable in all aspects of competitive cheer and is our novice/tiny teams expert."
            },
            {
              "label": "Lanie Mullis - Coach",
              "text": "Lanie began cheer and gymnastics as a child. She was a junior coach here at LCC and has decided to continue her coaching journey with us. Lanie is knowledgeable in basing grips as well as routine timing."
            },
            {
              "label": "Madison Newby - Coach",
              "text": "Madison was new to coaching last season but is not new to competitive cheerleading. With her positive attitude, she brings knowledge in timing, routine counts, and several years of competitive cheer experience."
            },
            {
              "label": "Junior Coaches",
              "text": "You may see some of our athletes helping out as well. These junior coaches are experienced and were hand-picked by adult staff to help with the teams. They are trained and safe."
            }
          ]
        }
      ]
    },
    {
      "id": "levels",
      "title": "Teams and Levels",
      "blocks": [
        {
          "id": "levels-1",
          "type": "details",
          "title": "Novice",
          "entries": [
            {
              "label": "Best for",
              "text": "Beginners or athletes who are new to competitive cheer."
            },
            {
              "label": "Commitment",
              "text": "Low to moderate commitment with 1-2 practices per week for 1-1.5 hours."
            },
            {
              "label": "Competition / focus",
              "text": "Competitions are local and low pressure. Teams are scored but not ranked by the judging panel."
            },
            {
              "label": "Financial commitment",
              "text": "Less financial commitment."
            },
            {
              "label": "Level goal",
              "text": "Introduce athletes to competitive cheer while having fun!"
            }
          ]
        },
        {
          "id": "levels-2",
          "type": "details",
          "title": "Prep",
          "entries": [
            {
              "label": "Best for",
              "text": "Athletes with some cheer experience or those who want to advance their skills without the pressure of elite competitions."
            },
            {
              "label": "Commitment",
              "text": "Moderate commitment with 1-2 practices a week for 2 hours."
            },
            {
              "label": "Competition / focus",
              "text": "Teams focus on skill progression and routine execution while focusing on quality of cheer routines. Most competitions are local but can be regional or national; teams are scored and ranked by a judges panel at competitions."
            },
            {
              "label": "Financial commitment",
              "text": "Moderate costs, with less costly uniforms and choreography (if any choreography fee applies)."
            }
          ]
        },
        {
          "id": "levels-3",
          "type": "details",
          "title": "Elite",
          "entries": [
            {
              "label": "Best for",
              "text": "Experienced athletes who are ready to be committed to high-level competitive cheerleading."
            },
            {
              "label": "Commitment",
              "text": "Higher commitment with 2-3 practices a week for 2 hours each, as well as conditioning and choreography sessions."
            },
            {
              "label": "Competition / focus",
              "text": "Focuses on advanced skills, precision of routine, and a high level of excellence in execution. Competitions are regional and potentially national."
            },
            {
              "label": "Financial commitment",
              "text": "High financial commitment with premium uniform and professional choreography."
            },
            {
              "label": "Level goal",
              "text": "Instilling discipline and dedication in order to achieve the highest level of success at competitions."
            }
          ]
        }
      ]
    },
    {
      "id": "placement",
      "title": "Athlete Placement",
      "blocks": [
        {
          "id": "placement-1",
          "type": "list",
          "items": [
            "We are very focused on helping each individual excel to the best of their ability and helping them realize their full potential. We firmly believe that our success originates from the dedication and commitment of our athletes and parents.",
            "We encourage positive attitudes and respectful behavior within the LCC program. We carefully consider each athlete and their team placement. Ultimately, our goal is to place your athlete where they will grow with self-confidence and be the best that they can be! A team cannot be successful without individual greatness.",
            "There may be athletes on any team who tumble at different levels; this is standard as a small gym. Athletes will also be placed based on their abilities to stunt, jump, and dance."
          ]
        },
        {
          "id": "placement-2",
          "type": "heading",
          "text": "Age Groups",
          "large": false
        },
        {
          "id": "placement-3",
          "type": "list",
          "items": [
            "Some ages differ for Elite/Prep.",
            "Novice-Tiny: 2018-2022",
            "Tiny: 2018-2020",
            "Mini: 2016 and later",
            "Youth: 2012 and later",
            "Junior: 2009 and later",
            "Senior: 2006-2015"
          ]
        },
        {
          "id": "placement-4",
          "type": "heading",
          "text": "Tumbling Skills by Level: Prep and Elite",
          "large": false
        },
        {
          "id": "placement-5",
          "type": "groups",
          "layout": "grid",
          "groups": [
            {
              "title": "Level 1",
              "items": [
                "Forward roll or handstand roll",
                "Cartwheels, round-offs, backbends",
                "Back walkovers, front walkovers"
              ]
            },
            {
              "title": "Level 2",
              "items": [
                "Standing back handspring",
                "Round-off back handspring; front handspring",
                "Front walkover series"
              ]
            },
            {
              "title": "Level 3",
              "items": [
                "Standing back handspring series",
                "Round-off back handspring tuck and round-off tuck",
                "Aerial, punch front"
              ]
            },
            {
              "title": "Level 4",
              "items": [
                "Standing tuck and back handspring tuck",
                "Round-off back handspring layout plus forward skill connection"
              ]
            },
            {
              "title": "Level 5",
              "items": [
                "Jump tuck; 2 to a layout",
                "Round-off back handspring full; any forward series connection"
              ]
            }
          ]
        }
      ]
    },
    {
      "id": "attendance",
      "title": "Attendance Policy / Conduct",
      "blocks": [
        {
          "id": "attendance-1",
          "type": "list",
          "items": [
            "Athletes are allowed to participate in school sports, but practices missed should be as limited as possible.",
            "Athletes are allowed 4 excused practices per season and 2 unexcused practices. Practices are excused for reasons such as major illness or injury, family death, family wedding, or a game for a school sport. Travel sports are not excused. Work is also unexcused.",
            "All absences must be submitted on the Google Doc form.",
            "Gymnastics is also mandatory for cheerleaders, and the same attendance policy applies.",
            "Students/Athletes are not allowed, under any circumstance, to participate in activities such as smoking, vaping, the use of illegal substances, drugs, pills not prescribed to them by a physician, or drinking. These acts will result in punishments such as sitting out of competitions or possible elimination from the program.",
            "Late Pick Up Fee - We understand things happen. Always feel free to message your coach when you’re going to be late to pick up your child. We will start charging a $5 fee if you’re later than 15 minutes to pick up your child. We have other teams and classes to get to, and we cannot legally leave your child unsupervised while we coach.",
            "Practice Wear - Your team will have a designated color to wear to practice. Athletes are expected to wear black shorts and the color shirt they are assigned, along with their black cheer shoes.",
            "Injury Policy - If your child is injured, they will have to supply a doctor’s note and a release note to the coaches. While they are injured, they are still expected to be at practice with their team to show engagement and so they know all changes and can jump right back in upon their return. Absences can be discussed with the coaches and may be excused at the coaches’ discretion; otherwise, the absence will count as unexcused."
          ]
        }
      ]
    },
    {
      "id": "cost",
      "title": "Cost",
      "blocks": [
        {
          "id": "cost-1",
          "type": "paragraph",
          "text": "Transparency of costs and payments is a high priority of this gym. You, as a payer, have the right to know what you are paying for and when you are paying for it. PLEASE ask Kelsey ANY questions about costs. IT IS HIGHLY ENCOURAGED!",
          "bold": false
        },
        {
          "id": "cost-2",
          "type": "callout",
          "tone": "pink",
          "title": "Midseason Withdrawal / Quitting Fee",
          "text": "There is a $350 quitting fee if you/your child decides to quit midseason. This fee will go toward reworking the routine. If the uniform has not been paid for by the parent, the uniform must also be returned to the gym. This applies to every athlete on a Prep team or higher."
        },
        {
          "id": "cost-3",
          "type": "heading",
          "text": "Elite Teams",
          "large": true
        },
        {
          "id": "cost-4",
          "type": "paragraph",
          "text": "Estimated season total: around $3,000. This estimate includes a combination of standalone season costs and payments made to the gym.",
          "bold": true
        },
        {
          "id": "cost-5",
          "type": "table",
          "columns": [
            "Item",
            "Amount",
            "Due / Notes"
          ],
          "rows": [
            [
              "Choreography",
              "Estimated $340 / athlete",
              "Due June 1. Amount is estimated until final teams are created."
            ],
            [
              "Clean-up fee",
              "$90",
              "Due September 1."
            ],
            [
              "Uniform",
              "About $300 / athlete",
              "Can be fundraised. If your child has a uniform from last season, this cost does not apply."
            ],
            [
              "Shoes",
              "Around $60",
              "Brand may vary. Shoes must be black cheer shoes; black tennis shoes do not qualify."
            ],
            [
              "Bows",
              "$36",
              ""
            ],
            [
              "Monthly tuition",
              "$110",
              "Due on the 1st of every month."
            ],
            [
              "Competition fees",
              "$110",
              "Due on the 15th of every month; can be fundraised."
            ],
            [
              "Music for routines",
              "$50",
              ""
            ],
            [
              "Coaches fees",
              "$75",
              ""
            ],
            [
              "Banquet fee",
              "$5",
              ""
            ]
          ],
          "centered": false
        },
        {
          "id": "cost-6",
          "type": "heading",
          "text": "Elite Costs Not Included",
          "large": false
        },
        {
          "id": "cost-7",
          "type": "list",
          "items": [
            "Travel expenses such as gas, food, and housing for competitions.",
            "Family fees for competitions (entry fees).",
            "If Elite teams attend an end-of-season event such as Small Gym Show Down in Alabama or Florida Finals, this is an ADDITIONAL COST and is not included in any of the prices above."
          ]
        },
        {
          "id": "cost-8",
          "type": "heading",
          "text": "Prep Teams",
          "large": true
        },
        {
          "id": "cost-9",
          "type": "paragraph",
          "text": "Estimated season total: around $2,550. This estimate includes a combination of standalone costs and costs paid to the gym. Recurring payments are $90 on the 1st and $90 on the 15th of each month; the payment on the 15th can be fundraised.",
          "bold": true
        },
        {
          "id": "cost-10",
          "type": "table",
          "columns": [
            "Item",
            "Amount",
            "Due / Notes"
          ],
          "rows": [
            [
              "Choreography",
              "Estimated $340 / athlete",
              "Includes the initial summer choreography. Due June 1. Amount is estimated until final teams are created."
            ],
            [
              "Clean-up fee",
              "Estimated $90 / athlete",
              "Due September 1."
            ],
            [
              "Monthly tuition",
              "$90",
              "Due on the 1st of every month."
            ],
            [
              "Competition fees",
              "$90",
              "Due on the 15th of every month; can be fundraised."
            ],
            [
              "Uniform",
              "Around $300",
              "Same as Elite."
            ],
            [
              "Bows",
              "$36",
              ""
            ],
            [
              "Shoes",
              "Around $50",
              "Depending on brand."
            ],
            [
              "Music",
              "$40",
              "Due June 1."
            ],
            [
              "Coaches fee",
              "$50",
              ""
            ],
            [
              "Banquet fee",
              "$5",
              ""
            ]
          ],
          "centered": false
        },
        {
          "id": "cost-11",
          "type": "heading",
          "text": "Novice Teams",
          "large": true
        },
        {
          "id": "cost-12",
          "type": "paragraph",
          "text": "Estimated season total: around $1,600. This estimate includes a combination of standalone costs and costs paid to the gym. Recurring payments are $65 on the 1st and $65 on the 15th of each month; the payment on the 15th can be fundraised.",
          "bold": true
        },
        {
          "id": "cost-13",
          "type": "table",
          "columns": [
            "Item",
            "Amount",
            "Due / Notes"
          ],
          "rows": [
            [
              "Monthly tuition",
              "$65",
              "Due on the 1st of every month."
            ],
            [
              "Competition fees",
              "$65",
              "Due on the 15th of every month; can be fundraised."
            ],
            [
              "Uniform",
              "$125",
              ""
            ],
            [
              "Bows",
              "$36",
              ""
            ],
            [
              "Shoes",
              "$40",
              ""
            ],
            [
              "Music",
              "$40",
              ""
            ],
            [
              "Choreography",
              "$50",
              ""
            ],
            [
              "Coaches fee",
              "$50",
              ""
            ],
            [
              "Banquet fee",
              "$5",
              ""
            ]
          ],
          "centered": false
        }
      ]
    },
    {
      "id": "schedule",
      "title": "Schedule",
      "blocks": [
        {
          "id": "schedule-1",
          "type": "heading",
          "text": "Practices",
          "large": false
        },
        {
          "id": "schedule-2",
          "type": "list",
          "items": [
            "Practices will begin July 6th."
          ]
        },
        {
          "id": "schedule-3",
          "type": "callout",
          "tone": "green",
          "title": "Mandatory Summer Choreography",
          "text": "Summer choreography is around June 13-21 and is mandatory for all teams unless prior arrangements are made."
        },
        {
          "id": "schedule-4",
          "type": "list",
          "items": [
            "Elite teams will practice two times a week on Mondays and Thursdays for two hours each day through the month of July, then will switch to Sundays and Mondays beginning August 9th.",
            "A third practice might be added the week before competitions if the coaches deem it necessary.",
            "Prep teams will practice every Monday and every other Thursday for 1.5 hours each day through the month of July, then will switch to every Monday and every other Sunday beginning August 9th.",
            "An additional practice may be added the week before a competition if coaches deem it necessary.",
            "Novice teams will practice once a week on Mondays for 1 hour.",
            "A second practice may be added the week before a competition if coaches deem it necessary."
          ]
        },
        {
          "id": "schedule-5",
          "type": "heading",
          "text": "Competitions",
          "large": false
        },
        {
          "id": "schedule-6",
          "type": "callout",
          "tone": "pink",
          "title": "Dates Subject to Change",
          "text": "Competition dates are subject to change due to cost or event cancellation."
        },
        {
          "id": "schedule-7",
          "type": "groups",
          "layout": "table",
          "groups": [
            {
              "title": "Elite",
              "items": [
                "11/22 - Apex, Owensboro",
                "12/5 - Global, Owensboro",
                "1/9-1/10 - MCDA, French Lick",
                "1/23-1/24 - Royal, Owensboro",
                "2/6 - All Out, Indy",
                "2/20-2/21 - Deep South, Cincinnati",
                "Tentative: 3/13-3/14 - Wave/GMCE, French Lick",
                "End of season"
              ]
            },
            {
              "title": "Prep",
              "items": [
                "12/5 - Global, Owensboro",
                "1/9-1/10 - MCDA, French Lick",
                "1/23-1/24 - Royal, Owensboro",
                "2/6 - All Out, Indy",
                "3/13-3/14 - Wave/GMCE, French Lick"
              ]
            },
            {
              "title": "Novice",
              "items": [
                "12/5 - Global, Owensboro",
                "1/9-1/10 - MCDA, French Lick",
                "1/23-1/24 - Royal, Owensboro"
              ]
            }
          ]
        }
      ]
    },
    {
      "id": "tryouts",
      "title": "Tryout Information",
      "blocks": [
        {
          "id": "tryouts-1",
          "type": "paragraph",
          "text": "Tryouts are actually just an evaluation of the child’s skills so the coaches know where to place them. Every child will make a team, no matter their skill level!",
          "bold": false
        },
        {
          "id": "tryouts-2",
          "type": "paragraph",
          "text": "All students should wear a plain black shirt and plain black shorts with their cheer shoes if they have them.",
          "bold": false
        },
        {
          "id": "tryouts-3",
          "type": "table",
          "columns": [
            "Group",
            "Age",
            "Warm Up",
            "Tryouts"
          ],
          "rows": [
            [
              "Tiny/Novice Age Groups",
              "5-7 yrs old",
              "12:00 PM - Warm up",
              "12:30 PM - Tryouts begin"
            ],
            [
              "Mini-Youth",
              "8-11 yrs old",
              "2:30 PM - Warm up",
              "3:00 PM - Tryouts begin"
            ],
            [
              "Junior-Senior",
              "12+ yrs old",
              "4:00 PM - Warm up",
              "4:30 PM - Tryouts begin"
            ]
          ],
          "centered": true
        }
      ]
    }
  ],
  "acknowledgement": "I have read the contract above and understand my responsibilities as an athlete/parent. I will comply with this contract to the best of my ability. I understand that the prices listed, as well as dates of practices and competitions, are subject to change within reason."
}$contract$::jsonb
where not exists (select 1 from public."CheerContractVersions" where version_number = 1);

-- The wording did not change before this migration, so every existing
-- signature was for version 1.
insert into public."CheerContractSignatures" (enrollment_id, version_id)
select enrollment.enrollment_id::text, version.version_id
from public."CheerEnrollments" as enrollment
cross join public."CheerContractVersions" as version
where enrollment.contract_signed is true
  and version.version_number = 1
  and not exists (
    select 1
    from public."CheerContractSignatures" as signature
    where signature.enrollment_id = enrollment.enrollment_id::text
  );

-- Tell the API about the new tables and functions right away.
notify pgrst, 'reload schema';
