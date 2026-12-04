# Carlogisticsapp

Relay Dispatch is a vehicle delivery demo with fictional jobs. Download and open `index.html` in a browser. Choose **Fill office login** or **Fill driver login**, then **Sign in**.

## Client walkthrough

1. In the office overview, choose **New job**. Enter a fictional vehicle and route, choose Jamie Cole, and save. Open the new job if you want to edit its deadline or assignment.
2. Sign out, then use the driver login in the same browser. Open the job and select **Start collection**, **Mark collected** and **Start delivery** in turn. Enter a location and save each status. Attach a sample handover photo if you have one.
3. Use **Parked check-in** to report a town, city or village. Choose **Delayed** and flag it to the office to demonstrate the attention queue. Open **Job support** to send a message or request office help.
4. Back on the office login, find the job on the **Driver board**. It lists open jobs by delivery deadline, with the last reported place, status and time. Review the flagged issue, download the photo and reply to the driver from **Support**.
5. Return to the driver login and mark the job delivered. The job leaves the driver board and remains in the delivery schedule.

The demo saves changes in browser storage. Keep the walkthrough on the same browser and file or site URL. If serving the demo at one URL, two tabs on the same browser profile can show the office and driver views together. Locations come from driver updates and check-ins. The assistant uses scripted replies. Use fictional details, sample photos and disposable demo passwords.

## Publishing

A private repository does not make its GitHub Pages site private. If public distribution of this fictional-data demo is approved, enable **Settings → Pages → Deploy from a branch** and select **main / (root)** on a supported GitHub plan.

Before a staff pilot, deploy server-side authentication, job-level access checks, private photo storage and a shared backend.
