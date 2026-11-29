# TaskQuest — Known Limitations

## PWA Notifications & Background Scheduling

- **No guaranteed exact-time alarms**: Browser and PWA notifications (including Web Push) are best-effort and depend on browser support, notification permissions, network availability, and operating system power/battery management (such as Android Doze mode or Windows background app throttling).
- **App closed / offline**: When the device is offline, push notifications cannot be delivered until connectivity returns. When the app is open, in-app reminders can supplement Web Push.
- **Future native path**: If stricter background alarm scheduling is needed later, a native Android wrapper (e.g., Capacitor) can be evaluated after the PWA MVP is stable.

## Photo Proof Verification

- Uploaded proof photos are user-submitted evidence stored privately per account; TaskQuest does not perform automatic AI verification of task completion.
