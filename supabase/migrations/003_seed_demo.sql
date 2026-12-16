-- =============================================================================
-- JT-Logement-RDC — 003_seed_demo.sql
-- 8 annonces de démonstration réalistes à Kinshasa (is_demo = true).
-- Elles ne sont pas achetables : start_manual_payment refuse les annonces de
-- démonstration. Pour les retirer avant le lancement :
--   delete from public.properties where is_demo;
-- =============================================================================

-- Idempotent : on repart d'un seed propre.
delete from public.properties where is_demo = true;

-- Le trigger guard_property_insert force normalement status = 'draft' et
-- remet les compteurs à zéro : on le contourne pour ce contenu de démo.
select set_config('app.bypass_guard', '1', false);

with p as (
  insert into public.properties (
    title, property_type, monthly_rent, commune, quartier, landmark,
    bedrooms, bathrooms, furnished, available_from, description,
    status, is_demo, author_name, published_at, expires_at,
    likes, views, shares
  )
  values
  (
    'Studio meublé au cœur de la Gombe', 'Studio', 450.00, 'Gombe', 'Golf',
    'Boulevard du 30 Juin', 1, 1, true, current_date,
    'Studio entièrement meublé avec cuisine équipée et climatisation. Immeuble sécurisé avec gardien 24h/24, à deux pas des banques et des restaurants du boulevard. Eau et électricité incluses dans les charges.',
    'active', true, 'JT-Logement-RDC', now() - interval '3 hours', now() + interval '10 years',
    48, 512, 12
  ),
  (
    'Appartement 2 chambres à Ngaliema', 'Appartement', 600.00, 'Ngaliema', 'Ma Campagne',
    'Marché de Ma Campagne', 2, 1, false, current_date,
    'Bel appartement de deux chambres avec salon spacieux et balcon. Quartier calme et résidentiel, proche des écoles et du marché. Parking privé pour une voiture.',
    'active', true, 'JT-Logement-RDC', now() - interval '1 day', now() + interval '10 years',
    35, 402, 8
  ),
  (
    'Chambre simple près de l''UNIKIN', 'Chambre simple', 50.00, 'Lemba', 'Super Lemba',
    'Université de Kinshasa (UNIKIN)', 1, 1, false, current_date,
    'Chambre simple dans une parcelle familiale, idéale pour un étudiant. Douche et toilettes partagées, eau courante disponible. À dix minutes à pied du campus de l''UNIKIN.',
    'active', true, 'JT-Logement-RDC', now() - interval '2 days', now() + interval '10 years',
    22, 268, 5
  ),
  (
    'Chambre partagée à Masina', 'Chambre partagée', 60.00, 'Masina', 'Sans-Fil',
    'Marché de la Liberté', 1, 1, false, current_date,
    'Chambre partagée pour deux personnes, loyer par personne. Cour commune avec espace pour étendre le linge. Accès facile au marché de la Liberté et aux bus du boulevard Lumumba.',
    'active', true, 'JT-Logement-RDC', now() - interval '3 days', now() + interval '10 years',
    14, 187, 3
  ),
  (
    'Maison 3 chambres à Limete', 'Maison', 250.00, 'Limete', 'Industriel',
    'Boulevard Lumumba', 3, 2, false, current_date,
    'Maison individuelle avec trois chambres, salon, cuisine et deux salles d''eau. Grande parcelle clôturée avec place de parking. Convient à une famille, quartier desservi par les bus.',
    'active', true, 'JT-Logement-RDC', now() - interval '4 days', now() + interval '10 years',
    41, 620, 15
  ),
  (
    'Studio moderne à Kintambo', 'Studio', 120.00, 'Kintambo', 'Jamaïque',
    'Marché de Kintambo', 1, 1, true, current_date,
    'Studio meublé récemment rénové avec kitchenette et salle d''eau privée. Compteur prépayé, quartier animé et bien desservi. Idéal pour un jeune professionnel.',
    'active', true, 'JT-Logement-RDC', now() - interval '6 days', now() + interval '10 years',
    19, 233, 4
  ),
  (
    'Résidence meublée à Bandalungwa', 'Résidence', 180.00, 'Bandalungwa', 'Bandal',
    'Marché de Bandalungwa', 1, 1, true, current_date,
    'Chambre en résidence meublée avec sécurité et ménage des parties communes. Eau et internet inclus. À quelques minutes du stade Tata Raphaël et du centre-ville.',
    'active', true, 'JT-Logement-RDC', now() - interval '8 days', now() + interval '10 years',
    27, 341, 6
  ),
  (
    'Appartement 1 chambre à Matete', 'Appartement', 90.00, 'Matete', 'Tomba',
    'Marché de Matete', 1, 1, false, current_date,
    'Appartement d''une chambre avec salon et cuisine séparée. Parcelle calme avec cour, proche du marché de Matete. Eau disponible tous les jours, électricité prépayée.',
    'active', true, 'JT-Logement-RDC', now() - interval '9 days', now() + interval '10 years',
    11, 154, 2
  )
  returning id, title
)
insert into public.property_images (property_id, url, position)
select p.id, v.url, v.pos
from p
join (values
  ('Studio meublé au cœur de la Gombe', '/photos/house.jpg', 0),
  ('Studio meublé au cœur de la Gombe', '/photos/lounge.jpg', 1),
  ('Studio meublé au cœur de la Gombe', '/photos/kitchen.jpg', 2),
  ('Studio meublé au cœur de la Gombe', '/photos/shower.jpg', 3),

  ('Appartement 2 chambres à Ngaliema', '/photos/lounge.jpg', 0),
  ('Appartement 2 chambres à Ngaliema', '/photos/kitchen.jpg', 1),
  ('Appartement 2 chambres à Ngaliema', '/photos/shower.jpg', 2),
  ('Appartement 2 chambres à Ngaliema', '/photos/garden.jpg', 3),

  ('Chambre simple près de l''UNIKIN', '/photos/house.jpg', 0),
  ('Chambre simple près de l''UNIKIN', '/photos/toilet.jpg', 1),
  ('Chambre simple près de l''UNIKIN', '/photos/shower.jpg', 2),

  ('Chambre partagée à Masina', '/photos/garden.jpg', 0),
  ('Chambre partagée à Masina', '/photos/house.jpg', 1),
  ('Chambre partagée à Masina', '/photos/toilet.jpg', 2),

  ('Maison 3 chambres à Limete', '/photos/house.jpg', 0),
  ('Maison 3 chambres à Limete', '/photos/lounge.jpg', 1),
  ('Maison 3 chambres à Limete', '/photos/kitchen.jpg', 2),
  ('Maison 3 chambres à Limete', '/photos/garden.jpg', 3),

  ('Studio moderne à Kintambo', '/photos/fridge.jpg', 0),
  ('Studio moderne à Kintambo', '/photos/lounge.jpg', 1),
  ('Studio moderne à Kintambo', '/photos/shower.jpg', 2),

  ('Résidence meublée à Bandalungwa', '/photos/lounge.jpg', 0),
  ('Résidence meublée à Bandalungwa', '/photos/kitchen.jpg', 1),
  ('Résidence meublée à Bandalungwa', '/photos/shower.jpg', 2),
  ('Résidence meublée à Bandalungwa', '/photos/toilet.jpg', 3),

  ('Appartement 1 chambre à Matete', '/photos/house.jpg', 0),
  ('Appartement 1 chambre à Matete', '/photos/kitchen.jpg', 1),
  ('Appartement 1 chambre à Matete', '/photos/lounge.jpg', 2)
) as v(title, url, pos) on v.title = p.title;

select set_config('app.bypass_guard', '0', false);
