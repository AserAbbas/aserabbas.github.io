# Aser Abbas

Public website for Aser Abbas, Ph.D., P.E., University of Rhode Island.

This repository contains the reviewed HTML, CSS, JavaScript, original media and
responsive images. Videos use YouTube and the contact form uses Google Forms.

GitHub Pages is deployed by `.github/workflows/pages.yml`. Checks run before the
workflow stages only the files listed in `maintenance/public-release-manifest.json`
and uploads that verified artifact. Deployment depends on the successful checks.
The manifest records the maintained source commit and exact approved file bytes.
The established custom domain and HTTPS settings remain in GitHub Pages.

The publishing workflow checks resource preservation, local links and metadata,
multi-keyword publication search, direct news links, and slideshow behavior.
Experimental previews and internal authoring material are excluded from the
deployed artifact. The earlier site-health workflow retains weekly link checks.

Prepare updates in the maintained source, run its identity-bound release checks,
and generate a newly reviewed manifest. Editing a payload file without updating
its approved manifest causes publication checks to fail. Preserve original media,
released teaching tools and separately maintained SRipple documentation.
