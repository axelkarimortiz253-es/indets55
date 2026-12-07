
const { createApp } = Vue;

// ==========================================
// 1. CONEXIÓN CON FIREBASE
// ==========================================

const auth = firebase.auth();
const db = firebase.firestore();

// ==========================================
// 2. PERSISTENCIA LOCAL (CELULAR Y PC)
// ==========================================

db.enablePersistence({ synchronizeTabs: true })
  .catch(error => {
    console.warn("Persistencia local:", error.code);
  });

// ==========================================
// 3. APLICACIÓN TURNOS TURBO
// ==========================================

createApp({

  data() {
    return {
      alumnos: [],
      nuevo: {
        nombre: ""
      },

      buscar: "",
      mensaje: "",

      usuario: null,
      cargando: true,

      nubeActiva: true,
      conexionLista: false,
      errorConexion: false,

      estadoConexion: "Esperando conexión con Firebase...",
      etiquetaConexion: "Conectando",

      alumnoqr: null,
      bloqueado: true,

      scanner: null,
      escuchador: null,
      observadorAuth: null
    };
  },

  // ==========================================
  // 4. FILTRAR ALUMNOS
  // ==========================================

  computed: {
    alumnosfiltrados() {
      return this.alumnos.filter(alumno =>
        alumno.nombre
          .toLowerCase()
          .includes(this.buscar.toLowerCase())
      );
    }
  },

  // ==========================================
  // 5. FUNCIONES
  // ==========================================

  methods: {

    // CONECTAR CON GITHUB
    async conectarGitHub() {
      try {
        this.cargando = true;

        const provider = new firebase.auth.GithubAuthProvider();

        await auth.signInWithPopup(provider);

        this.mensaje = "Conexión con GitHub exitosa.";

      } catch (error) {
        this.mensaje = "Error al conectar con GitHub: " + error.message;
      } finally {
        this.cargando = false;
      }
    },

    // CERRAR SESIÓN
    async desconectarGitHub() {
      try {
        await auth.signOut();
        this.mensaje = "Sesión cerrada correctamente.";
      } catch (error) {
        this.mensaje = "Error al cerrar sesión: " + error.message;
      }
    },

    // ========================================
    // 6. ESCUCHAR CAMBIOS DE AUTENTICACIÓN
    // ========================================

    iniciarConexion() {

      this.observadorAuth = auth.onAuthStateChanged(user => {

        if (this.escuchador) {
          this.escuchador();
          this.escuchador = null;
        }

        this.usuario = user;
        this.alumnos = [];
        this.cargando = false;

        if (!user) {

          this.bloqueado = true;
          this.conexionLista = false;

          this.estadoConexion =
            "Conecta tu cuenta de GitHub para sincronizar.";

          this.etiquetaConexion = "Sin iniciar sesión";

          return;
        }

        this.bloqueado = false;

        this.estadoConexion = "Sincronizando alumnos...";
        this.etiquetaConexion = "Conectando";

        // Cada usuario tiene su propia lista
        const referencia = db
          .collection("usuarios")
          .doc(user.uid)
          .collection("alumnos");

        // ESCUCHA EN TIEMPO REAL
        this.escuchador = referencia
          .orderBy("fecha", "asc")
          .onSnapshot(
            { includeMetadataChanges: true },
            snapshot => {

              this.alumnos = snapshot.docs.map(doc => ({
                id: doc.id,
                ...doc.data()
              }));

              const desdeCache = snapshot.metadata.fromCache;

              this.conexionLista = !desdeCache;
              this.errorConexion = false;

              this.estadoConexion = desdeCache
                ? "Mostrando datos guardados localmente. Esperando sincronización."
                : "Datos sincronizados correctamente.";

              this.etiquetaConexion = desdeCache
                ? "Modo sin conexión"
                : "En línea";

              this.cargando = false;
            },

            error => {

              this.errorConexion = true;
              this.conexionLista = false;

              this.estadoConexion =
                "Error de sincronización: " + error.message;

              this.etiquetaConexion = "Error";
              this.cargando = false;
            }
          );

      });
    },

    // ========================================
    // 7. AGREGAR ALUMNO
    // ========================================

    async agregarAlumno() {

      const nombre = this.nuevo.nombre.trim();

      if (!nombre) {
        this.mensaje = "Escribe el nombre del alumno.";
        return;
      }

      if (!this.usuario) {
        this.mensaje = "Primero conecta tu cuenta de GitHub.";
        return;
      }

      try {

        await db
          .collection("usuarios")
          .doc(this.usuario.uid)
          .collection("alumnos")
          .add({

            nombre: nombre,
            atendido: false,

            fecha: firebase.firestore.FieldValue.serverTimestamp()

          });

        this.nuevo.nombre = "";

        this.mensaje = "Alumno registrado correctamente.";

      } catch (error) {

        this.mensaje = "Error al guardar alumno: " + error.message;

      }
    },

    // ========================================
    // 8. MARCAR ALUMNO COMO ATENDIDO
    // ========================================

    async marcarAtendido(alumno) {

      if (!this.usuario) return;

      try {

        await db
          .collection("usuarios")
          .doc(this.usuario.uid)
          .collection("alumnos")
          .doc(alumno.id)
          .update({
            atendido: true
          });

        this.mensaje =
          alumno.nombre + " ha sido atendido.";

      } catch (error) {

        this.mensaje =
          "Error al actualizar alumno: " + error.message;

      }
    },

    // ========================================
    // 9. GENERAR CÓDIGO QR
    // ========================================

    generarqr(alumno) {

      this.alumnoqr = alumno;

      this.$nextTick(() => {

        const contenedor =
          document.getElementById("codigoQR");

        if (!contenedor) return;

        contenedor.innerHTML = "";

        new QRCode(contenedor, {

          text: alumno.id,

          width: 190,
          height: 190

        });

      });
    },

    // ========================================
    // 10. ACTIVAR CÁMARA
    // ========================================

    async iniciarscanner() {

      try {

        if (!this.usuario) {
          this.mensaje = "Primero conecta tu cuenta.";
          return;
        }

        if (!this.scanner) {
          this.scanner = new Html5Qrcode("reader");
        }

        if (this.scanner.isScanning) return;

        await this.scanner.start(

          { facingMode: "environment" },

          {
            fps: 10,
            qrbox: 250
          },

          async codigo => {

            await this.procesarQR(codigo);

            await this.detenerscanner();

          }

        );

        this.mensaje = "Cámara activada correctamente.";

      } catch (error) {

        this.mensaje =
          "No se pudo activar la cámara: " + error.message;

      }
    },

    // ========================================
    // 11. PROCESAR CÓDIGO QR
    // ========================================

    async procesarQR(codigo) {

      if (!this.usuario) return;

      try {

        const referencia = db
          .collection("usuarios")
          .doc(this.usuario.uid)
          .collection("alumnos")
          .doc(codigo.trim());

        const documento = await referencia.get();

        if (!documento.exists) {

          this.mensaje =
            "Este código QR no pertenece a ningún alumno.";

          return;
        }

        if (documento.data().atendido) {

          this.mensaje =
            "Este alumno ya fue atendido.";

          return;
        }

        await referencia.update({
          atendido: true
        });

        this.mensaje =
          documento.data().nombre +
          " registrado como atendido.";

      } catch (error) {

        this.mensaje =
          "Error al procesar QR: " + error.message;

      }
    },

    // ========================================
    // 12. DETENER CÁMARA
    // ========================================

    async detenerscanner() {

      if (this.scanner && this.scanner.isScanning) {

        try {

          await this.scanner.stop();

          this.mensaje = "Cámara detenida.";

        } catch (error) {

          this.mensaje =
            "No se pudo detener la cámara.";

        }
      }
    }

  },

  // ==========================================
  // 13. INICIAR APLICACIÓN
  // ==========================================

  mounted() {
    this.iniciarConexion();
  },

  // ==========================================
  // 14. LIMPIAR CONEXIONES
  // ==========================================

  beforeUnmount() {

    if (this.escuchador) {
      this.escuchador();
    }

    if (this.observadorAuth) {
      this.observadorAuth();
    }

    if (this.scanner && this.scanner.isScanning) {

      this.scanner.stop().catch(error => {
        console.warn("Error al detener cámara:", error);
      });

    }
  }

}).mount("#app");
