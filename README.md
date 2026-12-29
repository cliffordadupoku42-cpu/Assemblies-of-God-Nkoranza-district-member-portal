# Assemblies of God Nkoranza District Church Membership Portal

A district-level membership portal for Assemblies of God churches in Nkoranza District, Bono East Region, Ghana, adapted from the supplied Assemblies of God portal. It includes a public membership application, member sign-in, digital membership cards, district announcements, church resources, member support and administrator tools.

## Changes made
- Rebranded the portal from a Media Team portal to an Assemblies of God District Church Membership Portal.
- Changed the public application to collect membership category, church, district, region and contact details.
- Reused the existing database `media_area` column to store the membership category. This preserves compatibility with your current Supabase table.
- Updated dashboard, card, announcement, support and leadership wording for district church membership.
- Kept the existing Supabase internal role `national_admin` for compatibility with the existing database policies; the interface calls this role District Administrator. The `executive` role is used for assigned church/district leaders.

## Connect Supabase
1. Open `app.js`.
2. Replace `YOUR_SUPABASE_PROJECT_URL` with your Supabase Project URL.
3. Replace `YOUR_SUPABASE_ANON_PUBLIC_KEY` with the anon/publishable public key.
4. Save. Never put a service-role or secret key in browser code.

## Database compatibility
If you already ran the original schema and the December 25 upgrade migration in your existing Supabase project, do not run them again for this rebrand. The application form continues to send the existing required `media_area` field, using the selected membership category as its value. Existing tables and policies are not changed by this ZIP.

## District Administrator
The existing database uses the protected internal role `national_admin`. Create/invite your own account in Supabase Authentication, copy its user UUID, then run this once in the SQL Editor after verifying the selected project:

```sql
update public.profiles
set role = 'national_admin'
where id = 'PASTE-YOUR-AUTH-USER-UUID-HERE';
```

Only use the UUID of an account you control. Keep administrator credentials private.

## Configure your district
The portal is preconfigured for Nkoranza District, Bono East Region, Ghana. Add the official district office address and contact details when available. Sign in as District Administrator and use the district/church management form to add the correct region, district and congregation names. Assign church/district leaders only to verified accounts and set their exact scope.

## Deploy
Back up your existing Netlify site first. Upload the extracted project files to the existing site, test the deploy preview, then publish. Test visitor application, member sign-in, executive scope and District Administrator access separately.

## Security
This is a starter portal, not an independently audited production membership system. Review Supabase Row Level Security and privacy, data retention, backups, email verification and password recovery before collecting real member data. Never expose service-role credentials.


## Church department field (added December 28, 2026)
The membership application now asks applicants to select a church department, including Men’s Ministry, Women’s Ministry, Youth Ministry, Children’s Ministry, Sunday School, Worship/Music, Prayer, Evangelism, Missions, Ushering, Protocol, Media/Technical, Welfare, Discipleship, Pastoral/Leadership, or Not yet assigned. The District Administrator can see the selected department when reviewing applications.

Before deploying this updated version, run `supabase/migrations/20261228_add_church_department.sql` once in the Supabase SQL Editor. This adds the `department` column without deleting or changing existing records.


## Department management features (added December 28, 2026)
The portal now supports all department workflows together:
- Members select a church department on the public membership application.
- Approved applicants inherit their selected department when their Supabase account is created.
- The District Administrator can assign a department to an existing account and designate a department head.
- Department heads receive a private department workspace showing members assigned to their own department only. Supabase Row Level Security controls this access.
- The District Administrator can publish announcements to all district members, a region, or one selected department. Department-targeted announcements are visible only to authenticated members assigned to that department.

### Required database migration
After the existing schema and portal migrations have been applied, run `supabase/migrations/20261228_department_management.sql` once in the Supabase SQL Editor. The migration is additive and preserves existing membership and announcement records. Back up the project before applying database changes.

After migration, sign in as District Administrator, open the Department heads and assignments panel, select a registered account, choose its department, and choose whether the person is a department head. Department heads must already have a Supabase account.


## Official church logo
The supplied Assemblies of God logo has been added to the website header and homepage hero area. The image is stored at `assets/assemblies-of-god-logo.webp`. Keep the `assets` folder when deploying; the HTML references this relative path.


## 3D church logo
The header and homepage use the updated high-gloss 3D Assemblies of God logo at `assets/assemblies-of-god-logo.webp`. Keep the assets folder when deploying.
