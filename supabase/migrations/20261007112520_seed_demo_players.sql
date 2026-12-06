/*
# Seed demo players into the database

1. Purpose
- Create demo player accounts so the Discover page isn't empty for new users.
- Each demo player gets an auth account (so they can potentially log in) and a profile row.

2. New Data
- 12 demo players inserted into auth.users and profiles tables.
- Passwords are set to 'pipspips123' for all demo accounts.
- UUIDs are generated with gen_random_uuid() and stored in a temp table so we can reference them across both inserts.

3. Security
- No schema changes. RLS policies already allow authenticated users to read all profiles.
- Demo accounts are standard auth users with email/password.

4. Important Notes
- Uses a DO block to create users and profiles in sequence.
- Emails use a fake domain (pipsdemo.com) to avoid conflicts with real users.
- Idempotent: checks if a demo email already exists before creating.
*/

DO $$
DECLARE
  demo_players jsonb[] := ARRAY[
    jsonb_build_object(
      'email', 'elena@pipsdemo.com',
      'name', 'Elena',
      'age', '28',
      'neighborhood', 'Le Marais',
      'photo', 'https://images.pexels.com/photos/39598425/pexels-photo-39598425.jpeg?auto=compress&cs=tinysrgb&h=650&w=940',
      'skill', 'Expert',
      'equipment', 'has_board',
      'style', 'competitive',
      'is_vip', true,
      'bio', 'Habituée des tournois. J''adore l''adrénaline du vide. Je cherche des parties sérieuses.'
    ),
    jsonb_build_object(
      'email', 'marco@pipsdemo.com',
      'name', 'Marco',
      'age', '32',
      'neighborhood', 'Belleville',
      'photo', 'https://images.pexels.com/photos/39087408/pexels-photo-39087408.jpeg?auto=compress&cs=tinysrgb&h=650&w=940',
      'skill', 'Intermediate',
      'equipment', 'has_board',
      'style', 'casual',
      'is_vip', false,
      'bio', 'Joueur du dimanche en café. Café, discussion et un bon lancer de dés.'
    ),
    jsonb_build_object(
      'email', 'lina@pipsdemo.com',
      'name', 'Lina',
      'age', '25',
      'neighborhood', 'Canal Saint-Martin',
      'photo', 'https://images.pexels.com/photos/2019949/pexels-photo-2019949.jpeg?auto=compress&cs=tinysrgb&h=650&w=940',
      'skill', 'Beginner',
      'equipment', 'needs_board',
      'style', 'casual',
      'is_vip', false,
      'bio', 'Nouvelle au jeu mais complètement accro ! Je cherche des profs patients et une ambiance détendue.'
    ),
    jsonb_build_object(
      'email', 'david@pipsdemo.com',
      'name', 'David',
      'age', '35',
      'neighborhood', 'Bastille',
      'photo', 'https://images.pexels.com/photos/2379004/pexels-photo-2379004.jpeg?auto=compress&cs=tinysrgb&h=650&w=940',
      'skill', 'Expert',
      'equipment', 'needs_board',
      'style', 'competitive',
      'is_vip', true,
      'bio', 'Classé dans le top 50 de la ville. Mises élevées uniquement. Venez avec votre meilleur jeu.'
    ),
    jsonb_build_object(
      'email', 'sofia@pipsdemo.com',
      'name', 'Sofia',
      'age', '29',
      'neighborhood', 'Oberkampf',
      'photo', 'https://images.pexels.com/photos/2970404/pexels-photo-2970404.jpeg?auto=compress&cs=tinysrgb&h=650&w=940',
      'skill', 'Intermediate',
      'equipment', 'has_board',
      'style', 'casual',
      'is_vip', false,
      'bio', 'Vin, backgammon et bonne compagnie. Mon plateau me suit partout.'
    ),
    jsonb_build_object(
      'email', 'karim@pipsdemo.com',
      'name', 'Karim',
      'age', '31',
      'neighborhood', 'Châtelet',
      'photo', 'https://images.pexels.com/photos/5496471/pexels-photo-5496471.jpeg?auto=compress&cs=tinysrgb&h=650&w=940',
      'skill', 'Expert',
      'equipment', 'has_board',
      'style', 'competitive',
      'is_vip', true,
      'bio', 'Champion méditerranéen 2019. Pas de pitié sur le plateau, que des sourires après.'
    ),
    jsonb_build_object(
      'email', 'yuki@pipsdemo.com',
      'name', 'Yuki',
      'age', '27',
      'neighborhood', 'République',
      'photo', 'https://images.pexels.com/photos/7408297/pexels-photo-7408297.jpeg?auto=compress&cs=tinysrgb&h=650&w=940',
      'skill', 'Beginner',
      'equipment', 'needs_board',
      'style', 'casual',
      'is_vip', false,
      'bio', 'J''ai appris les règles le mois dernier. Très motivée pour jouer et rencontrer du monde !'
    ),
    jsonb_build_object(
      'email', 'thomas@pipsdemo.com',
      'name', 'Thomas',
      'age', '38',
      'neighborhood', 'Quartier Latin',
      'photo', 'https://images.pexels.com/photos/8217534/pexels-photo-8217534.jpeg?auto=compress&cs=tinysrgb&h=650&w=940',
      'skill', 'Intermediate',
      'equipment', 'has_board',
      'style', 'competitive',
      'is_vip', false,
      'bio', 'Joueur stratégique. Je lis le compte de points comme un livre. Jouons.'
    ),
    jsonb_build_object(
      'email', 'clara@pipsdemo.com',
      'name', 'Clara',
      'age', '24',
      'neighborhood', 'Saint-Germain',
      'photo', 'https://images.pexels.com/photos/1858177/pexels-photo-1858177.jpeg?auto=compress&cs=tinysrgb&h=650&w=940',
      'skill', 'Intermediate',
      'equipment', 'has_board',
      'style', 'casual',
      'is_vip', false,
      'bio', 'Backgammon et pastis en terrasse. Le combo parfait pour un dimanche après-midi.'
    ),
    jsonb_build_object(
      'email', 'nicolas@pipsdemo.com',
      'name', 'Nicolas',
      'age', '30',
      'neighborhood', 'Nation',
      'photo', 'https://images.pexels.com/photos/1681010/pexels-photo-1681010.jpeg?auto=compress&cs=tinysrgb&h=650&w=940',
      'skill', 'Expert',
      'equipment', 'has_board',
      'style', 'competitive',
      'is_vip', true,
      'bio', 'Joueur de compétition. J''analyse chaque coup. Trouvons un café et jouons sérieusement.'
    ),
    jsonb_build_object(
      'email', 'amelie@pipsdemo.com',
      'name', 'Amélie',
      'age', '26',
      'neighborhood', 'Montmartre',
      'photo', 'https://images.pexels.com/photos/1130626/pexels-photo-1130626.jpeg?auto=compress&cs=tinysrgb&h=650&w=940',
      'skill', 'Beginner',
      'equipment', 'needs_board',
      'style', 'casual',
      'is_vip', false,
      'bio', 'Découverte du backgammon grâce à un voyage en Grèce. Je cherche des partenaires patients !'
    ),
    jsonb_build_object(
      'email', 'omar@pipsdemo.com',
      'name', 'Omar',
      'age', '33',
      'neighborhood', 'Bastille',
      'photo', 'https://images.pexels.com/photos/1043471/pexels-photo-1043471.jpeg?auto=compress&cs=tinysrgb&h=650&w=940',
      'skill', 'Expert',
      'equipment', 'has_board',
      'style', 'competitive',
      'is_vip', false,
      'bio', 'Joueur depuis 15 ans. Le backgammon est une science. Venez apprendre ou défier.'
    )
  ];
  player jsonb;
  player_id uuid;
  existing_id uuid;
  encrypted_pass text;
BEGIN
  -- Generate a bcrypt hash for 'pipspips123' using crypt
  encrypted_pass := crypt('pipspips123', gen_salt('bf'));

  FOREACH player IN ARRAY demo_players LOOP
    -- Check if user already exists
    SELECT id INTO existing_id FROM auth.users WHERE email = player->>'email' LIMIT 1;

    IF existing_id IS NULL THEN
      -- Create auth user
      player_id := gen_random_uuid();
      INSERT INTO auth.users (
        instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
        created_at, updated_at, raw_app_meta_data, raw_user_meta_data,
        confirmation_token, recovery_token, email_change_token_new, email_change
      )
      VALUES (
        '00000000-0000-0000-0000-000000000000',
        player_id,
        'authenticated',
        'authenticated',
        player->>'email',
        encrypted_pass,
        now(),
        now(),
        now(),
        '{}'::jsonb,
        '{}'::jsonb,
        '', '', '', ''
      );

      -- Insert profile
      INSERT INTO profiles (id, name, age, neighborhood, photo, skill, equipment, style, is_vip, bio)
      VALUES (
        player_id,
        player->>'name',
        player->>'age',
        player->>'neighborhood',
        player->>'photo',
        player->>'skill',
        player->>'equipment',
        player->>'style',
        (player->>'is_vip')::boolean,
        player->>'bio'
      )
      ON CONFLICT (id) DO NOTHING;
    END IF;
  END LOOP;
END $$;
