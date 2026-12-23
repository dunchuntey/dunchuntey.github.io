---
title: Skeletons - Quickstart and Overview
main: true
summary: Unearthing skeletons, getting to know them, and exploiting them
---

### Contents

 - **[Starting quickishly](#starting-quickishly)**

 - **[So you pressed the big button...](#so-you-pressed-the-big-button)**

 - **[Modes, triads and 7th chords, and conversion](#modes-triads-and-7th-chords-and-conversion)** 
	 - [Modes](#modes)
	 - [Triads & 7th Chords](#triads--7th-chords)
	 - [Conversion](#conversion)

 - **[Saving skeleton seed](#saving-skeleton-seed)**

 - **[Options](#options)**
	 - [Staff](#staff)
	 - [Show](#show)
	 - [Symbols](#symbols)
	 - [Start note](#start-note)
	 - [Length and Grouping ](#length-and-grouping)

## Starting quickishly

### You're in a hurry:

1. Press the largest button you can see:

	1.1 Press the `Play` button to hear the skeleton.

3. Use the skeleton as you see fit.

## So you pressed the big button...

A reprobate skeleton will have been unearthed. You should see it represented in both staff notation and tablature (you can change this via the `Options` button).

Press notes on the staff or numbers on the tablature to select/deselect and hear those notes individually. Note that you can simultaneously select more notes on the staff than on the tab; the tab only allows you to select what would technically be playable on a guitar (a note per string), not accounting for finger length or number of knuckles.

Press the `Play chord` button to hear the combination of notes you just pressed. Hopefully you thought out which ones to press in advance. If not, and your chord is a bit avant-garde, press the `Clear selection` button.

The `Stop` button will release you from the shame of any mess you made.

The button that reads `Reprobate` is the nature selection menu. 

Alternatively, you can tick the `Randomise nature` checkbox below the button you pressed at the beginning (the biggest one) to get a different nature each time you press the big button from the beginning.

A button most likely reading `Muted pluck`, directly to the right of the nature selection menu, is where you can choose a different sound for your skeleton to be squeezed through. You can also transpose the octave of the sound relative to the pitches shown on the staff or tab.

## Modes, triads and 7th chords, and conversion

### Modes

Below the notation you will most likely but not always see `Modes:` followed by some anachronistic numerals. Pressing these will display the possible "[modes](https://en.wikipedia.org/wiki/Mode_(music))" of the current skeleton. All elements of the UI will accommodate the new mode.

### Triads & 7th Chords

Next to the modes you'll see the `Triads` and  `7ths`  buttons. Pressing either one while it's already active (illustrated by the pink highlight) will display the corresponding options. Pressing either one while it's not active will make it not not active and display the corresponding chords.

The options for triads are:
-  `Closed`  (closed position triad voicings and their inversions) or
-  `Open`  (open position ["spread"] triad voicings and their inversions)[^1]
-  `Both`

and:
-  `All`  (major, minor, augmented, and diminished triads) or 
-  `Simple`  (major and minor triads)

The options for 7th chords are:
-  `Closed`  (closed position 7th chords and their inversions) or
-  `Open`  (open position ["spread"] 7th chord voicings and their inversions) or
-  `Drop`  (drop voicings and inversion drop voicings) or
- All possible combinations of the above, as each option is mutually exclusive

and:
-  `All`  (major, minor, dominant, half-diminished, diminished, minor major, and augmented major 7 chords) or
-  `Simple`  (major, minor, and dominant 7 chords)

Opting for any of the options immediately updates the list of chords.

The *`small purple refresh`* buttons next to both the `Triads` and `7ths` buttons will either reorder the chords for whichever view you currently have selected, or switch you to the other view and display the appropriate chords.

The *`small purple play`* button to the left of the first chord name allows you to cycle through the chords, in order, with each press.

Notice, also, if you will, that doing the immediately above or pressing on an individual chord reveals:
- Available voicings for that chord (current is highlighted)
- The `Reorder from here` button, which allows you to reorder the chords using the currently chosen chord and voicing as the point of departure for the voice-leading rules.

### Conversion

The remaining button in this row is `Convert`. This function lets you see how the current skeleton would be interpreted either by the rules that define other natures or by the rules of the same nature with a different grouping value, where possible. All elements of the UI accommodate the nature you convert to, and pressing the `<-- Back to...` button above the top controls will take you back to your inital skeleton.

## Saving skeleton seed

The `Open` and `Copy` buttons found directly below the **`Unearth`** button allow you to manually save and recall skeleton seeds:
- Press `Copy` to copy the skeleton's unique seed to your clipboard.
- Press `Open` to display a text field where you can paste a skeleton's seed. Press the button again, or press enter, to load the seed.
You can also bookmark the page when you find a skeleton you like; the seed is contained in the URL and will be recalled with the saved address.

## Options

### Staff

How you'd prefer staff notation to be presented.

- Grand staff
- Treble clef, 8vb

### Show

Whether you'd like to view skeletons as staff notation, tablature, or both.

- Notation and tab
- Notation only
- Tab only

### Symbols

Display sharps as flats or flats as sharps.

### Start note

The note the skeleton starts on, between E2 and A3 (Frets 0 and 17 on the low E string of a guitar in standard tuning). Chosen at random by default, with a slight bias towards starting below D3 (fret 10 on the low E string).

### Length and Grouping 

These two variables are fundamental to determining a skeleton's overall shape, density, and general wieldiness. Values in one dictate the possible values in the other. They are chosen at random by default, but, again, the randomisation is biased towards "sweet spot" settings. The chef therefore tends to recommend leaving them alone.



[^1]: In this program, triads and 7th chords are only considered valid if playable on the figurative or literal guitar without betraying the bounds of the skeleton; i.e., if a necessary interval exists on the same string, it won't count towards chord construction. I thought this to be a worthwhile design choice as I personally find there to be diminishing returns to having more options. Arbitrary constraints can be fun.