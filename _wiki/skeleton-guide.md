# An overview of the skeleton tool

### Contents

 - **[Starting quickishly](#starting-quickishly)**

 - **[Modes, triads, and conversion](#modes-triads-and-conversion)** 
	 - [Modes](#modes)
	 - [Triads](#triads)
	 - [Conversion](#conversion)

 - **[Saving skeleton seed](#saving-skeleton-seed)**

 - **[What, why, how](#what_why_how)**
	 - [What](#what)
	 - [Why](#why)
	 - [Whow](#how)

 - **[Further reading](#further-reading)**

## Starting quickishly

### You're in a hurry:

1. Press the largest button you can see.
	
	1.1 Press the *Play* button to hear the <mark>skeleton</mark>, if you feel like it.

2. Use the skeleton as you see fit on your instrument of choice.

### So you pressed the big button...

A <mark>reprobate</mark> skeleton will have been unearthed. You should see it represented in both staff notation and tablature (you can change this via the *Options* button).

Press notes on the staff or numbers on the tablature to select and hear those notes individually.

Press the *Play chord* button to hear the combination of notes you just pressed. Hopefully you thought out which ones to press in advance. If not, and your chord is a bit avant-garde, press the *Clear selection* button.

The *Stop* button will release you from the shame of any mess you made.

The button that reads *Reprobate* is the nature selection menu. 

Generally, the chef recommends the Reprobate or Flagellant.

Alternatively, you can tick the *Randomise nature* checkbox below the button you pressed at the beginning (the biggest one) to get a different nature each time you press the big button from the beginning.

A button most likely reading *Muted pluck*, directly to the right of the nature selection menu, is where you can choose a different sound for your skeleton to be squeezed through. You can also transpose the octave of the sound relative to.

## Modes, triads, and conversion

### Modes

Below the notation you will most likely but not always see *Modes:* followed by some anachronistic numerals. Pressing these will display the possible "[modes](https://en.wikipedia.org/wiki/Mode_(music))" of the current skeleton. All elements of the UI now accommodate the new mode.

### Triads

Next to the modes you'll see the *Triads* button, the pressing of which opens the options available for the display of triads (you may have noticed that a selection of triad names were displayed upon the pressing of the big button, if not, press the big button again until some do, if you care).

The options for triads include:
- *All* (major, minor, augmented, and diminished triads) or 
- *Simple* (major and minor triads)

and:
- *Open* (open position triads, i.e. constituent thirds can come from anywhere in the skeleton) or
- *Closed* (close position triads, i.e. consituent thirds must be immediately adjacent)[^1]

Changing any of the above immediately updates the list of triads.

The little refresh button next to the triad options will reorder the available triads. In all cases the triads are ordered from left to right using some basic voice-leading rules.

Notice then, if you will, that you can and should press on the triad names found below these buttons. 

Doing so plays the chosen triad and selects it. Then:
- Further voicings can be chosen, if available.
- You can use the *Reorder from here* button to reorder the list of triads using the currently selected triad (+ voicing) as a point of departure for the voice-leading rules.

### Conversion

The remaining button in this row is *Convert*, which allows you to see how the current skeleton would be interpreted either by the rules that define other natures or by the same nature with a different <mark>grouping</mark> value. All elements of the UI now accommodate the nature you convert to, and pressing the *<-- Back to...* button above the top controls will take you back to your inital skeleton.

## Saving skeleton seed

The *Open* and *Copy* buttons found directly below the *Unearth* button allow you to manually save and recall skeleton seeds:
- Press *Copy* to copy the skeleton's unique seed to your clipboard.
- Press *Open* to display a text field where you can paste a skeleton's seed. Press the button again to load the seed.
You can also bookmark the page when you find a skeleton you like; the seed is contained in the URL so it will be recalled with the saved address.

<a id="what_why_how"></a>
## What, Why, How

### What

Skeletons are primarily intended as tools to aid both creative and technical practice. Their strict frameworks are often "geographically" unfamiliar whilst remaining logically approachable, and if approached in good faith they can provide an effective means of undermining phsyical and mental muscle memory and instigating the exploration of new creative paths.

The "reprobate" skeleton is the purest expression of the idea I had for such a tool; an organised collection of pitches (or [set](https://en.wikipedia.org/wiki/Set_(music))) covering a fixed area of the guitar fretboard that would use a specific set of rules to govern its construction and therefore avoid overly resembling existing scales, or resembling scales at all.

The aforementioned rules allow

The original kernel that would eventually lead to the construction of this tool appeared very early in my career as a guitarist while essentially noodling and, I believe in retrospect, unconsciously trying to satisfy a desire to create or experience patterns that weren't those I knew I was expected to learn.

Indeed, most string instruments, fretted or not, are generously approachable enough to provide us with the ability to move physical patterns around the fingerboard for quick access to scales, chords, and other sounds that, on a more discriminating instrument, would only be available on acquisition of both further knowledge and technical ability. On, e.g., the guitar, learn the/a pattern for an A minor pentatonic over one octave starting on your low E string and you can start that pattern anywhere else on that string to play the same scale in all other keys. Move it onto the A string and you get the same instant gratification. But start that same pattern on the D string, even starting on the A there, and something strange happens, suddenly it doesn't sound right and you have to start thinking again.



<!-- original skeleton reprobate_2_5_s_0.4.5.7-->

<!-- Natures other than the retrobate and flagellant were gradually added purely out of a desire to do more than necessary — to refine by adding rather than taking away — so they're only available for posterity and for any accidentally worthy results they may produce. The retrobate and flagellant are ultimately the purest, or most honest, expression of the original concept. Frankly, they also provide the most interesting outcomes, in my opinion, with subsequent supposed expansions of the idea tending only to nurse neurotic maximalist proclivities.
Even the triad-finding functions almost seem a step too far into the land of too much, but I feel they're more of an accessory to the beast rather than an extra unwieldy appendage — a tool for the user and not a core part of the idea itself — so I decided they could stay. I had considered developing the voice-led triad list idea further with options for finding and moving through chunks of harmony drawing inspiration from organum triplum and organum quadruplum, but this felt too much like trying to algorithmically arrive at creativity; a slippery slope to say the least. -->

### Why

### How

## Further reading

The readme for the [initial program](https://github.com/dunchuntey/CS50P-Final-Project/blob/main/README.md#user-content-fnref-3-f09e9cc4b0958db43365e7ef27170c2a), which was limited both by my ability and the constraints of the CS50P final project.

[^1]: In this program and in both cases triads are only considered valid if playable on the guitar without straying from the set form of the skeleton; if a third exists on the same string, it doesn't count. Limitations are good.