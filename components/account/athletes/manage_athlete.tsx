"use client"

import { Field, FieldGroup } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Button } from "@/components/ui/button";
import { saveFamilyAthlete } from "@/app/actions/athletes"
import { useState } from "react"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"

export default function ManageAthleteCard({
    icon
    ,athleteId
    ,first_name
    ,last_name
    ,phone
    ,dob
    ,shirt_size
    ,gender
    ,open
    ,onOpenChange
    ,showTrigger = true
    }: 
    {icon: React.ReactNode
    ,athleteId?: number
    ,first_name?: string
    ,last_name?: string
    ,phone?: string
    ,dob?: string
    ,shirt_size?: string
    ,gender?: string
    ,open?: boolean
    ,onOpenChange?: (open: boolean) => void
    ,showTrigger?: boolean}
    ) {
    const [internalOpen, setInternalOpen] = useState(false)
    const [loading, setLoading] = useState(false)
    const [shirtSize, setShirtSize] = useState<string | undefined>(shirt_size)
    const [genderSelection, setGender] = useState<string | undefined>(gender)
    const [error, setError] = useState<string | null>(null)

    const dialogOpen = open ?? internalOpen
    const athleteName = [first_name, last_name].filter(Boolean).join(" ") || "athlete"
    const handleOpenChange = (nextOpen: boolean) => {
      setError(null)
      if (!nextOpen) {
        // Discard menu selections that were not saved.
        setShirtSize(shirt_size)
        setGender(gender)
      }
      if (open === undefined) {
        setInternalOpen(nextOpen)
      }
      onOpenChange?.(nextOpen)
    }
    
    const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setLoading(true)
    setError(null)

    const form = new FormData(e.currentTarget)
    const first_name = form.get("first_name")?.toString().trim() ?? ""
    const last_name = form.get("last_name")?.toString().trim() ?? ""
    const phone = form.get("phone")?.toString() ?? ""
    const dob = form.get("dob")?.toString() ?? ""
    const shirt_size = shirtSize ?? ""
    const gender = genderSelection ?? ""

    if (!first_name || !last_name) {
        setLoading(false)
        setError("First and last name are required.")
        return
    }

    try {
      const result = await saveFamilyAthlete({ athleteId, firstName: first_name, lastName: last_name, phone, dob, shirtSize: shirt_size, gender })
      if (!result.ok) { setError(result.message); return }
      handleOpenChange(false)
      window.location.reload()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The athlete could not be saved.")
    } finally {
      setLoading(false)
    }
  }

    return (
        <Dialog open={dialogOpen} onOpenChange={handleOpenChange}>
            {showTrigger ? <DialogTrigger asChild>
                <Button className={athleteId ? "bg-transparent hover:bg-zinc-300 text-white font-bold" : "bg-purple-500 dark:bg-purple-500 dark:hover:bg-purple-600 hover:bg-purple-600 text-white font-bold"} type="button" variant="outline" aria-label={athleteId ? `Edit ${athleteName}` : undefined}>{icon}</Button>
            </DialogTrigger> : null}
            <DialogContent className="sm:max-w-sm">
                <form onSubmit={handleSubmit}>
                <DialogHeader>
                    <DialogTitle>
                        {athleteId ? "Edit Athlete" : "Add Athlete"}
                    </DialogTitle>
                    <DialogDescription>
                    {athleteId ? null : "You are only billed for athletes with active enrollments in gymnastics or cheer"}
                    </DialogDescription>
                </DialogHeader>
                <FieldGroup className="mb-6 no-scrollbar max-h-[70vh] overflow-y-auto mt-6">
                    <Field>
                        <Label htmlFor="first-name-1">First Name</Label>
                        <Input id="first-name-1" name="first_name" defaultValue={first_name ?? ""} placeholder="Jane" required/>
                    </Field>
                    <Field>
                        <Label htmlFor="last-name-1">Last Name</Label>
                        <Input id="last-name-1" name="last_name" defaultValue={last_name ?? ""} placeholder="Doe" required/>
                    </Field>
                    <Field>
                        <Label htmlFor="gender-1">
                            Gender
                        </Label>
                        <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                                <Button variant="outline">{genderSelection ?? "Select Gender"}</Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent>
                                <DropdownMenuGroup>
                                    <DropdownMenuItem onClick={() => setGender("Female")}>Female</DropdownMenuItem>
                                    <DropdownMenuItem onClick={() => setGender("Male")}>Male</DropdownMenuItem>
                                </DropdownMenuGroup>
                            </DropdownMenuContent>
                        </DropdownMenu>
                    </Field>
                    <Field>
                        <Label htmlFor="phone-1">Phone</Label>
                        <Input id="phone-1" name="phone" defaultValue={phone ?? ""} placeholder="(123) 456-7890"/>
                    </Field>
                    <Field>
                        <Label htmlFor="dob-1">Date of Birth</Label>
                        <Input id="dob-1" name="dob" type="date" defaultValue={dob ?? ""} placeholder="MM/DD/YYYY"/>
                    </Field>
                    <Field>
                        <Label htmlFor="shirt-1">
                            Shirt Size
                        </Label>
                        <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                                <Button variant="outline">{shirtSize ?? "Select Size"}</Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent>
                                <DropdownMenuGroup>
                                    <DropdownMenuItem onClick={() => setShirtSize("YS")}>YS</DropdownMenuItem>
                                    <DropdownMenuItem onClick={() => setShirtSize("YM")}>YM</DropdownMenuItem>
                                    <DropdownMenuItem onClick={() => setShirtSize("YL")}>YL</DropdownMenuItem>
                                    <DropdownMenuItem onClick={() => setShirtSize("YXL")}>YXL</DropdownMenuItem>
                                    <DropdownMenuItem onClick={() => setShirtSize("S")}>S</DropdownMenuItem>
                                    <DropdownMenuItem onClick={() => setShirtSize("M")}>M</DropdownMenuItem>
                                    <DropdownMenuItem onClick={() => setShirtSize("L")}>L</DropdownMenuItem>
                                    <DropdownMenuItem onClick={() => setShirtSize("XL")}>XL</DropdownMenuItem>
                                </DropdownMenuGroup>
                            </DropdownMenuContent>
                        </DropdownMenu>
                    </Field>
                </FieldGroup>
                {error && <div className="text-sm text-red-600 mb-2">{error}</div>}
                <DialogFooter>
                    <DialogClose asChild>
                        <Button type="button" variant="outline">Cancel</Button>
                    </DialogClose>
                    <Button type="submit" disabled={loading}>
                        {loading ? "Loading..." : athleteId ? "Update" : "Add"}
                    </Button>
                </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}
