// Banco de palabras (español). Cada entrada: "Palabra|Pista del impostor|Palabra del infiltrado"
// Las pistas son vagas a propósito. Un "!" delante marca una palabra que el
// filtro Familiar deja fuera. Las categorías adult solo salen con Picante 18+.
// Los id de categoría son los mismos que en inglés.
import { parseBank } from './words.js';

const RAW = [
  {
    id: 'food', name: 'Comida y bebida', icon: '🍕', words: [
      'Pizza|Horno|Lasaña', 'Sushi|Océano|Poke', 'Tortitas|Fin de semana|Gofres', 'Tacos|Crujiente|Burrito',
      'Helado|Verano|Granizado', 'Palomitas|Cine|Nachos', 'Espaguetis|Enrollar|Ramen', 'Hamburguesa|Parrilla|Perrito caliente',
      'Chocolate|Derretir|Caramelo', 'Café|Mañana|Té', 'Cruasán|Hojaldre|Magdalena', 'Paella|Domingo|Arroz negro',
      'Tortilla de patatas|Huevo|Quiche', 'Churros|Chocolate caliente|Porras', 'Gazpacho|Frío|Salmorejo', 'Croquetas|Bechamel|Empanadillas',
      'Queso|Curado|Mantequilla', 'Miel|Pegajoso|Sirope', 'Batido|Batidora|Smoothie', 'Bocadillo|Merienda|Sándwich',
    ],
  },
  {
    id: 'animals', name: 'Animales', icon: '🦁', words: [
      'Pingüino|Andares|Frailecillo', 'Jirafa|Cuello|Camello', 'Pulpo|Brazos|Calamar', 'Canguro|Saltar|Ualabí',
      'Búho|Noche|Murciélago', 'Tiburón|Aleta|Delfín', 'Elefante|Memoria|Rinoceronte', 'Camaleón|Disfraz|Lagartija',
      'Perezoso|Lento|Koala', 'Pavo real|Presumido|Flamenco', 'Lobo|Manada|Zorro', 'Abeja|Zumbido|Avispa',
      'Cocodrilo|Dientes|Lagarto', 'Panda|Bambú|Oso polar', 'Caracol|Rastro|Babosa', 'León|Rey|Tigre',
      'Loro|Imitar|Tucán', 'Caballo|Galope|Cebra', 'Erizo|Pinchos|Puercoespín', 'Hámster|Rueda|Cobaya',
    ],
  },
  {
    id: 'places', name: 'Lugares', icon: '🏛️', words: [
      'Aeropuerto|Salidas|Estación de tren', 'Hospital|Urgencias|Farmacia', 'Biblioteca|Silencio|Librería', 'Playa|Toalla|Piscina',
      'Museo|Exposición|Galería de arte', '!Casino|Suerte|Salón recreativo', 'Zoo|Jaulas|Acuario', 'Cine|Pantalla|Teatro',
      'Gimnasio|Sudor|Estudio de yoga', 'Supermercado|Carrito|Mercado', '!Cárcel|Barrotes|Comisaría', 'Casa encantada|Crujidos|Cementerio',
      'Castillo|Torre|Palacio', 'Camping|Al aire libre|Cabaña', 'Parque de atracciones|Cola|Parque acuático', 'Restaurante|Carta|Cafetería',
      'Colegio|Timbre|Universidad', 'Granja|Establo|Rancho', 'Faro|Costa|Molino', 'Hotel|Recepción|Albergue',
    ],
  },
  {
    id: 'jobs', name: 'Profesiones', icon: '👩‍🚒', words: [
      'Bombero|Sirena|Policía', 'Médico|Bata|Enfermero', 'Profesor|Pizarra|Director', 'Cocinero|Fogones|Pastelero',
      'Piloto|Cabina|Azafata', 'Taxista|Volante|Conductor de autobús', 'Peluquero|Tijeras|Barbero', 'Dentista|Sonríe|Veterinario',
      '!Camarero|Propina|Barista', 'Cartero|Buzón|Repartidor', 'Granjero|Tractor|Jardinero', 'Fotógrafo|Flash|Cámara',
      'Abogado|Juicio|Juez', 'Mecánico|Llave inglesa|Fontanero', 'Detective|Lupa|Espía', 'Socorrista|Silbato|Nadador',
      'Payaso|Nariz roja|Mago', 'Arquitecto|Planos|Albañil',
    ],
  },
  {
    id: 'sports', name: 'Deportes', icon: '⚽', words: [
      'Fútbol|Gol|Rugby', 'Baloncesto|Canasta|Balonmano', 'Tenis|Raqueta|Pádel', 'Natación|Gorro|Waterpolo',
      'Ciclismo|Pedales|Spinning', 'Esquí|Nieve|Snowboard', 'Boxeo|Guantes|Kárate', 'Golf|Hoyo|Minigolf',
      'Surf|Olas|Bodyboard', 'Voleibol|Red|Vóley playa', 'Atletismo|Pista|Maratón', 'Gimnasia|Voltereta|Trampolín',
      'Escalada|Cuerda|Rocódromo', 'Patinaje|Hielo|Hockey', 'Bolos|Pleno|Petanca', 'Esgrima|Espada|Kendo',
      'Equitación|Silla|Polo', 'Vela|Viento|Remo',
    ],
  },
  {
    id: 'household', name: 'Casa', icon: '🛋️', words: [
      'Sofá|Siesta|Sillón', 'Nevera|Frío|Congelador', 'Lavadora|Centrifugado|Secadora', 'Microondas|Calentar|Horno',
      'Plancha|Arrugas|Vaporizador', 'Aspiradora|Ruido|Escoba', 'Cortinas|Ventana|Persiana', 'Almohada|Dormir|Cojín',
      'Espejo|Reflejo|Ventana', 'Lámpara|Luz|Vela', 'Tostadora|Desayuno|Sandwichera', 'Mando a distancia|Sofá|Mando de consola',
      'Secador de pelo|Aire caliente|Plancha de pelo', 'Despertador|Mañana|Móvil', 'Bañera|Espuma|Ducha', 'Maceta|Regar|Jarrón',
      'Paraguas|Lluvia|Chubasquero', 'Llaves|Puerta|Candado',
    ],
  },
  {
    id: 'vehicles', name: 'Vehículos', icon: '🚁', words: [
      'Helicóptero|Hélice|Avión', 'Bicicleta|Pedalear|Patinete', 'Tren|Vía|Metro', 'Barco|Puerto|Ferry',
      'Moto|Casco|Vespa', 'Autobús|Parada|Tranvía', 'Taxi|Bajada de bandera|Coche', 'Submarino|Profundidad|Barco',
      'Tractor|Campo|Cosechadora', 'Ambulancia|Sirena|Coche de bomberos', 'Globo aerostático|Cesta|Dirigible', 'Caravana|Vacaciones|Autocaravana',
      'Limusina|Lujo|Descapotable', 'Kayak|Remo|Canoa', 'Monopatín|Trucos|Patines', 'Teleférico|Cables|Telesilla',
    ],
  },
  {
    id: 'clothing', name: 'Ropa', icon: '🎩', words: [
      'Sombrero|Cabeza|Gorra', 'Bufanda|Cuello|Corbata', 'Pijama|Cama|Bata', 'Bañador|Piscina|Bikini',
      'Chaqueta|Abrigo|Jersey', 'Vaqueros|Tela|Leggings', 'Zapatillas|Correr|Sandalias', 'Botas|Barro|Katiuskas',
      'Guantes|Manos|Manoplas', 'Gafas de sol|Sol|Gafas', 'Vestido|Fiesta|Falda', 'Calcetines|Pies|Medias',
      'Cinturón|Hebilla|Tirantes', 'Sudadera|Capucha|Chándal', 'Delantal|Cocina|Babero', 'Corona|Rey|Tiara',
    ],
  },
  {
    id: 'nature', name: 'Naturaleza', icon: '🌋', words: [
      'Volcán|Lava|Géiser', 'Cascada|Caída|Río', 'Desierto|Arena|Playa', 'Bosque|Árboles|Selva',
      'Arcoíris|Colores|Aurora boreal', 'Tormenta|Truenos|Huracán', 'Montaña|Cima|Colina', 'Isla|Rodeada|Península',
      'Cueva|Oscura|Túnel', 'Glaciar|Hielo|Iceberg', 'Lago|Orilla|Estanque', 'Seta|Otoño|Trufa',
      'Cactus|Pinchos|Aloe vera', 'Girasol|Amarillo|Margarita', 'Nieve|Invierno|Granizo', 'Pantano|Barro|Ciénaga',
    ],
  },
  {
    id: 'tech', name: 'Tecnología', icon: '📱', words: [
      'Móvil|Bolsillo|Tableta', 'Ordenador portátil|Teclado|Ordenador de mesa', 'Auriculares|Música|Altavoz', 'Wifi|Contraseña|Bluetooth',
      'Videoconsola|Mando|Recreativa', 'Dron|Hélices|Helicóptero teledirigido', 'Robot|Metal|Androide', 'Selfie|Pose|Foto',
      'Cargador|Batería|Powerbank', 'Impresora|Papel|Escáner', 'Reloj inteligente|Muñeca|Pulsera de actividad', 'Emoji|Cara|Pegatina',
      'Contraseña|Secreto|PIN', 'Realidad virtual|Gafas|Realidad aumentada', 'Correo electrónico|Bandeja|Mensaje', 'Ratón|Clic|Panel táctil',
    ],
  },
  {
    id: 'fantasy', name: 'Fantasía', icon: '🐉', words: [
      'Dragón|Fuego|Dinosaurio', 'Unicornio|Cuerno|Pegaso', 'Mago|Varita|Bruja', 'Sirena|Cola|Tritón',
      'Vampiro|Colmillos|Hombre lobo', 'Hada|Alas|Duende', 'Gigante|Enorme|Ogro', 'Castillo encantado|Hechizo|Torre',
      'Fénix|Cenizas|Águila', 'Troll|Puente|Gnomo', 'Poción|Caldero|Veneno', 'Varita mágica|Hechizo|Escoba',
      'Tesoro|Cofre|Corona', 'Genio|Lámpara|Deseo', 'Caballero|Armadura|Príncipe', 'Elfo|Orejas puntiagudas|Enano',
    ],
  },
  {
    id: 'music', name: 'Música', icon: '🎸', words: [
      'Guitarra|Cuerdas|Ukelele', 'Piano|Teclas|Teclado', 'Batería|Ritmo|Tambor', 'Violín|Arco|Violonchelo',
      'Trompeta|Soplar|Saxofón', 'Micrófono|Escenario|Altavoz', 'Karaoke|Cantar|Concierto', 'Flauta|Agujeros|Clarinete',
      'Orquesta|Director|Banda', 'Rap|Rimas|Hip hop', 'DJ|Mezclas|Productor', 'Ópera|Soprano|Musical',
      'Flamenco|Palmas|Sevillanas', 'Arpa|Ángel|Lira', 'Disco de vinilo|Aguja|Casete', 'Gaita|Escocia|Acordeón',
    ],
  },
  {
    id: 'events', name: 'Fiestas y eventos', icon: '🎉', words: [
      'Navidad|Diciembre|Reyes Magos', 'Cumpleaños|Velas|Aniversario', 'Boda|Anillos|Bautizo', 'Halloween|Disfraz|Carnaval',
      'Nochevieja|Uvas|Año Nuevo', 'San Valentín|Corazones|Aniversario', 'Graduación|Birrete|Fin de curso', 'Fuegos artificiales|Cielo|Bengalas',
      '!Fiesta sorpresa|Secreto|Despedida', 'Pascua|Huevos|Semana Santa', 'Picnic|Mantel|Barbacoa', 'Feria|Casetas|Verbena',
      'Desfile|Carrozas|Procesión', 'Concierto|Entradas|Festival', 'Mudanza|Cajas|Reforma', 'Tomatina|Tomates|Batalla de agua',
    ],
  },
  {
    id: 'countries', name: 'Países', icon: '🌍', words: [
      'Japón|Sushi|China', 'Italia|Pasta|Grecia', 'México|Tacos|Colombia', 'Francia|Torre|Bélgica',
      'Egipto|Pirámides|Marruecos', 'Brasil|Samba|Argentina', 'Australia|Canguros|Nueva Zelanda', 'Canadá|Arce|Estados Unidos',
      'India|Especias|Tailandia', 'Noruega|Fiordos|Suecia', 'España|Siesta|Portugal', 'Reino Unido|Té|Irlanda',
      'Alemania|Salchichas|Austria', 'Perú|Machu Picchu|Bolivia', 'Rusia|Frío|Ucrania', 'Kenia|Safari|Tanzania',
    ],
  },
  {
    id: 'crime', name: 'Escena del crimen', icon: '🔎', words: [
      'Huella dactilar|Dedo|Pisada', 'Lupa|Aumentar|Prismáticos', 'Coartada|Excusa|Testigo', 'Esposas|Muñecas|Cadena',
      'Sospechoso|Interrogatorio|Testigo', '!Veneno|Frasco|Medicina', 'Caja fuerte|Combinación|Cofre', '!Robo de joyas|Diamante|Atraco al banco',
      'Disfraz|Bigote|Máscara', 'Pista|Rastro|Mapa', 'Detective privado|Gabardina|Policía', 'Huida|Coche|Persecución',
      '!Carterista|Bolsillo|Ladrón', 'Cámara de seguridad|Grabación|Alarma', 'Nota anónima|Recortes|Carta', 'Fiscal|Juicio|Abogado',
    ],
  },
  {
    id: 'space', name: 'Espacio', icon: '🚀', words: [
      'Astronauta|Traje|Cosmonauta', 'Luna|Cráteres|Marte', 'Sol|Calor|Estrella', 'Cohete|Cuenta atrás|Transbordador',
      'Agujero negro|Absorber|Galaxia', 'Meteorito|Impacto|Cometa', 'Saturno|Anillos|Júpiter', 'Telescopio|Lente|Microscopio',
      'Extraterrestre|Verde|Robot', 'Estación espacial|Órbita|Satélite', 'Eclipse|Sombra|Luna llena', 'Constelación|Dibujo|Estrella fugaz',
      'Gravedad|Caer|Ingravidez', 'Platillo volante|Luces|Cohete', 'Vía Láctea|Brazo|Nebulosa', 'Marte|Rojo|Venus',
    ],
  },
  {
    id: 'ocean', name: 'Bajo el mar', icon: '🐠', words: [
      'Ballena|Enorme|Orca', 'Medusa|Picadura|Anémona', 'Estrella de mar|Brazos|Erizo de mar', 'Caballito de mar|Cola|Pez payaso',
      'Arrecife de coral|Colores|Algas', 'Naufragio|Hundido|Submarino', 'Tortuga marina|Caparazón|Tortuga', 'Cangrejo|Pinzas|Langosta',
      'Perla|Ostra|Diamante', 'Buzo|Bombona|Snorkel', 'Delfín|Saltos|Marsopa', 'Tiburón martillo|Cabeza|Pez espada',
      'Calamar|Tinta|Sepia', 'Ancla|Cadena|Timón', 'Pez globo|Hincharse|Pez payaso', 'Foca|Hielo|León marino',
    ],
  },
  {
    id: 'games', name: 'Juegos y juguetes', icon: '🎲', words: [
      'Ajedrez|Rey|Damas', 'Puzle|Piezas|Cubo de Rubik', 'Muñeca|Vestidos|Peluche', 'Cometa|Viento|Globo',
      'Dados|Suerte|Ruleta', 'Escondite|Contar|Pilla pilla', 'Cartas|Baraja|Uno', 'Videojuego|Niveles|Recreativa',
      'Lego|Construir|Bloques de madera', 'Yoyó|Cuerda|Peonza', 'Columpio|Parque|Tobogán', 'Comba|Saltar|Goma elástica',
      'Parchís|Fichas|Oca', 'Canicas|Rodar|Chapas', 'Pistola de agua|Mojar|Globos de agua', 'Trampolín|Botar|Castillo hinchable',
    ],
  },
  {
    id: 'fruitveg', name: 'Frutas y verduras', icon: '🍎', words: [
      'Plátano|Amarillo|Mango', 'Fresa|Roja|Frambuesa', 'Sandía|Pepitas|Melón', 'Zanahoria|Conejo|Chirivía',
      'Piña|Hawái|Coco', 'Limón|Ácido|Lima', 'Uvas|Racimo|Cerezas', 'Brócoli|Árbol|Coliflor',
      'Patata|Puré|Boniato', 'Tomate|Ensalada|Pimiento rojo', 'Aguacate|Guacamole|Kiwi', 'Cebolla|Llorar|Ajo',
      'Naranja|Zumo|Mandarina', 'Calabaza|Halloween|Calabacín', 'Maíz|Mazorca|Guisantes', 'Melocotón|Pelusa|Albaricoque',
    ],
  },
  {
    id: 'sweets', name: 'Dulces y postres', icon: '🍰', words: [
      'Tarta|Velas|Magdalena', 'Flan|Caramelo|Natillas', 'Galleta|Crujiente|Bizcocho', 'Piruleta|Palo|Caramelo',
      'Algodón de azúcar|Feria|Nube', 'Gominolas|Ositos|Regaliz', 'Tiramisú|Café|Cheesecake', 'Donut|Agujero|Bollo',
      'Turrón|Navidad|Mazapán', 'Crepe|Fina|Tortita', 'Helado de chocolate|Cucurucho|Polo', 'Brownie|Nueces|Bizcocho de chocolate',
      'Arroz con leche|Canela|Natillas', 'Chicle|Pompas|Caramelo', 'Merengue|Blanco|Nube', 'Torrija|Semana Santa|Tostada francesa',
    ],
  },
  {
    id: 'science', name: 'Ciencia', icon: '🔬', words: [
      'Microscopio|Pequeño|Lupa', 'Imán|Atraer|Brújula', 'Átomo|Diminuto|Molécula', 'Dinosaurio|Fósil|Mamut',
      'Fotosíntesis|Hojas|Respiración', 'Electricidad|Rayo|Batería', 'ADN|Genes|Célula', 'Laboratorio|Probetas|Aula',
      'Energía solar|Paneles|Energía eólica', 'Bacteria|Gérmenes|Virus', 'Esqueleto|Huesos|Cráneo', 'Experimento|Hipótesis|Invento',
      'Termómetro|Fiebre|Barómetro', 'Cerebro|Pensar|Corazón', 'Bombilla|Idea|Linterna', 'Reciclaje|Contenedor|Compost',
    ],
  },
  {
    id: 'history', name: 'Historia', icon: '🏺', words: [
      'Pirámide|Faraón|Esfinge', 'Mosquetero|Espada|Bandolero', 'Vikingo|Barco|Pirata', 'Momia|Vendas|Esqueleto',
      'Acueducto|Romanos|Puente', 'Gladiador|Arena|Legionario', 'Pirata|Parche|Corsario', 'Cavernícola|Fuego|Neandertal',
      'Rey|Trono|Emperador', 'Colón|Carabelas|Magallanes', 'Edad de Piedra|Herramientas|Prehistoria', 'Templo griego|Columnas|Coliseo',
      'Cleopatra|Egipto|Nefertiti', 'Muralla China|Larga|Muro de Adriano', 'Imprenta|Libros|Máquina de escribir', 'Revolución|Rebelión|Guerra',
    ],
  },
  {
    id: 'spooky', name: 'Terror', icon: '👻', words: [
      'Fantasma|Sábana|Espíritu', 'Zombi|Cerebros|Momia', 'Bruja|Escoba|Mago', 'Calavera|Huesos|Esqueleto',
      'Murciélago|Cueva|Búho', 'Telaraña|Araña|Red', 'Ataúd|Caja|Tumba', 'Hombre lobo|Luna llena|Vampiro',
      'Vela negra|Cera|Candelabro', 'Cementerio|Lápidas|Iglesia', 'Payaso diabólico|Globo rojo|Muñeco poseído', 'Mansión encantada|Crujidos|Castillo',
      'Gato negro|Mala suerte|Cuervo', 'Caldero|Burbujas|Poción', 'Ouija|Espíritus|Bola de cristal', 'Frankenstein|Tornillos|Monstruo',
    ],
  },
  {
    id: 'hobbies', name: 'Aficiones', icon: '🎨', words: [
      'Pintar|Pincel|Dibujar', 'Cocinar|Receta|Repostería', 'Jardinería|Plantas|Huerto', 'Leer|Libro|Escribir',
      'Pescar|Caña|Barca', 'Fotografía|Lente|Vídeo', 'Bailar|Ritmo|Cantar', 'Coser|Aguja|Punto',
      'Senderismo|Mochila|Escalada', 'Yoga|Esterilla|Meditación', 'Videojuegos|Mando|Juegos de mesa', 'Coleccionar sellos|Álbum|Coleccionar monedas',
      'Puzles|Piezas|Crucigramas', 'Acampar|Tienda|Caravana', 'Origami|Papel|Manualidades', 'Escape room|Pistas|Gincana',
    ],
  },
  {
    id: 'date', adult: true, name: 'Noche de cita', icon: '💋', words: [
      'Primera cita|Nervios|Cita a ciegas', 'Cena con velas|Romántico|Picnic', 'Ramo de flores|Rosas|Bombones', 'Cita a ciegas|Sorpresa|App de citas',
      'Beso|Labios|Abrazo', 'Luna de miel|Viaje|Escapada', 'Ex|Pasado|Amor platónico', 'Ligar|Sonrisa|Piropo',
      'Fantasma (ghosting)|Desaparecer|Visto', 'Celos|Mirada|Inseguridad', 'Lencería|Encaje|Pijama', 'Mensaje subido de tono|Móvil|Foto',
      'Speed dating|Reloj|Cita a ciegas', 'Pedida de mano|Anillo|Boda', 'Despedida de soltero|Disfraces|Fiesta de cumpleaños', 'Ruptura|Lágrimas|Discusión',
    ],
  },
  {
    id: 'party', adult: true, name: 'Noche de fiesta', icon: '🍻', words: [
      'Resaca|Mañana|Dolor de cabeza', 'Chupito|Brindis|Cóctel', 'Discoteca|Pista|Bar', 'Botellón|Parque|Fiesta en casa',
      'Fotomatón|Atrezo|Selfie', 'Kebab|Madrugada|Pizza', 'Portero|Lista|Guardarropa', 'Juego de beber|Reglas|Yo nunca',
      'Barra libre|Pulsera|Happy hour', 'Afterparty|Amanecer|Fiesta en casa', 'Taxi a casa|Madrugada|Autobús nocturno', 'Cubata|Hielo|Mojito',
      'Fiesta de disfraces|Peluca|Carnaval', 'Pista de baile|Luces|Escenario', 'Brindis|Copas|Discurso', 'Despedida de soltera|Banda|Cumpleaños',
    ],
  },
  {
    id: 'awkward', adult: true, name: 'Momentos incómodos', icon: '😳', words: [
      'Bragueta abierta|Cremallera|Etiqueta por fuera', 'Mensaje a la persona equivocada|Enviar|Llamada sin querer', 'Silencio incómodo|Grillos|Pausa', 'Pillado mintiendo|Excusa|Pillado cotilleando',
      'Ruido de tripas|Hambre|Hipo', 'Saludar a un desconocido|Mano|Abrazo fallido', 'Olvidar un nombre|Cara|Olvidar un cumpleaños', 'Conocer a los suegros|Cena|Primera cita',
      'Caerse en público|Suelo|Tropezar', 'Comida entre los dientes|Espejo|Mancha en la camisa', 'Reunión con la cámara encendida|Pijama|Micrófono abierto', 'Encontrarse a tu ex|Supermercado|Encontrarse al jefe',
      'Pedo silencioso|Olor|Eructo', 'Mostrar fotos sin querer|Galería|Captura de pantalla', 'Me gusta a una foto antigua|Cotillear|Seguir sin querer', 'Llamar mamá a la profe|Clase|Llamar papá al jefe',
    ],
  },
  {
    id: 'guilty', adult: true, name: 'Placeres culpables', icon: '😈', words: [
      'Reality show|Drama|Telenovela', 'Comida basura|Grasa|Comida a domicilio', 'Maratón de series|Sofá|Saga de películas', 'Cotilleo|Secreto|Rumor',
      'Siesta de tres horas|Sofá|Dormir hasta tarde', 'Compras compulsivas|Carrito|Rebajas', 'Stalkear en redes|Perfil|Buscar al ex', 'Cantar en la ducha|Champú|Karaoke',
      'Desayunar pizza fría|Sobras|Cereales para cenar', 'Comer helado del bote|Cuchara|Nutella a cucharadas', 'Canción vergonzosa|Repetir|Hit del verano', 'Novela romántica|Portada|Comedia romántica',
      'Mirar el móvil en la cama|Pantalla|Scroll infinito', 'Faltar al gimnasio|Excusa|Saltarse la dieta', 'Hacerse selfies|Filtro|Posar', 'Leer el horóscopo|Signo|Tarot',
    ],
  },
];

export const CATEGORIES = parseBank(RAW);
