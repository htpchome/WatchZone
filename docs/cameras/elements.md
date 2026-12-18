# Home Assistant elements

Add a door state, sensor reading, or action button over a camera using Home
Assistant elements. Elements are configured per camera entity, so each lens
can have its own layout.

1. Open **Camera Settings → Edit Camera → Home Assistant Elements** and select
   **Configure elements**.
2. Choose **Add new element**, then select a type. Available types include
   **State badge**, **State icon**, **State label**, **Perform action button**,
   **Icon**, **Image**, and **Conditional**.
3. Configure the element's entity, content, conditions, or actions as
   applicable. For example, use a **State label** to show a door contact's
   current state or a **Perform action button** to run a Home Assistant action.
4. Select **Show positioning preview**. Drag or tap to place the element over
   the snapshot, or enter its **Horizontal (%)** and **Vertical (%)**
   coordinates. Reorder elements to change how they overlap.
5. Set **Element visibility** to **Always visible** or **Follow overlay
   controls**. Return to the camera editor, apply the camera changes, and save
   the card.

Element positions stay fixed when you zoom the video. Conditional elements
follow their configured conditions during viewing. An incomplete element
stays hidden until you fill in its required fields.
