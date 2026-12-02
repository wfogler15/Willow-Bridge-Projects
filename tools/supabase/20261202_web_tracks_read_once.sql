-- Website tracking: allow "Just once" reads (no schedule). Applied Dec 2, 2026.
alter table market.web_tracks drop constraint web_tracks_frequency_check;
alter table market.web_tracks add constraint web_tracks_frequency_check check (frequency in ('daily','weekly','once'));
