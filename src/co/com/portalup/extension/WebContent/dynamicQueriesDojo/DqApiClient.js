define([
	"dojo/Deferred",
	"dojo/request/xhr"
],
function(Deferred, xhr) {

	/**
	 * Llama al microservicio de DQ (proyectos y consultas) directamente desde el navegador (no pasa por el servidor de ICN), así que la
	 * URL debe ser accesible desde el equipo del usuario y el servicio debe permitir CORS desde el origen de ICN.
	 * Igual que SettingsClient, rechaza con { status, code, message }, donde message es apto para mostrar al usuario.
	 */
	var client = {
		/** URL base configurada en el plug-in (projectsApiUrl); la fija DQ tras getSettings. "" = no configurado. */
		baseUrl: null,

		/**
		 * { canDesign }: si el usuario puede usar el diseñador, según tbl_icn_designer_groups del microservicio (la
		 * misma regla con la que rechaza las escrituras).
		 */
		getDesignerAccess: function() {
			return send("GET", "/designer-access");
		},

		/**
		 * Identidad del usuario tal como la ve el microservicio (WebSphere): { containerPrincipal, ceUser: { name,
		 * shortName, dn, dnNormalized, id }, groups: [ { … } ] }. Son los valores que se pueden registrar en
		 * tbl_icn_designer_groups.
		 */
		getIdentity: function() {
			return send("GET", "/me/identity");
		},

		/**
		 * Lo que el usuario puede usar en "Consultas" (seguridad por proyecto): la forma de listProjectQueryCompose, solo
		 * con los proyectos que tienen al usuario o uno de sus grupos y sus consultas activas. Abierto a todos.
		 */
		listAccessibleProjects: function() {
			return send("GET", "/me/projects");
		},

		/** Grupos y usuarios del proyecto: [ { id, type: "USER" | "GROUP", name, displayName, status, createdAt, createdBy } ]. */
		getProjectPrincipals: function(projectId) {
			return send("GET", "/project/" + encodeURIComponent(projectId) + "/principals");
		},

		/** Reemplaza la lista: principals [ { type, name, displayName, status? } ] (vacía = nadie lo ve en "Consultas"). */
		setProjectPrincipals: function(projectId, principals) {
			return send("PUT", "/project/" + encodeURIComponent(projectId) + "/principals", { principals: principals });
		},

		/** Usuarios o grupos (type "USER" | "GROUP") del directorio de WebSphere que contienen text: [ { type, name, displayName } ]. */
		searchDirectory: function(type, text) {
			return send("GET", "/directory/search?type=" + encodeURIComponent(type) + "&q=" + encodeURIComponent(text));
		},

		/** Proyectos { id, name, description, status, createdAt }; status opcional: "ACTIVE" | "INACTIVE". */
		listProjects: function(status) {
			return send("GET", "/project" + (status ? "?status=" + encodeURIComponent(status) : ""));
		},

		getProject: function(id) {
			return send("GET", "/project/" + encodeURIComponent(id));
		},

		/** project: { name, description, status? } (sin status queda ACTIVE). Se resuelve con el proyecto creado. */
		createProject: function(project) {
			return send("POST", "/project", project);
		},

		/** project: { name, description, status? } (sin status se conserva). Se resuelve con el proyecto actualizado. */
		updateProject: function(id, project) {
			return send("PUT", "/project/" + encodeURIComponent(id), project);
		},

		deleteProject: function(id) {
			return send("DELETE", "/project/" + encodeURIComponent(id));
		},

		/**
		 * Consultas { id, name, cesql, config, status, ... }; status opcional: "ACTIVE" | "INACTIVE". config es la
		 * definición de la consulta (QuerySerializer) como texto JSON.
		 */
		listQueries: function(status) {
			return send("GET", "/query" + (status ? "?status=" + encodeURIComponent(status) : ""));
		},

		getQuery: function(id) {
			return send("GET", "/query/" + encodeURIComponent(id));
		},

		/** query: { name, cesql, config, status? } (sin status queda ACTIVE). Se resuelve con la consulta creada. */
		createQuery: function(query) {
			return send("POST", "/query", query);
		},

		/** query: { name, cesql, config, status? } (sin status se conserva). Se resuelve con la consulta actualizada. */
		updateQuery: function(id, query) {
			return send("PUT", "/query/" + encodeURIComponent(id), query);
		},

		deleteQuery: function(id) {
			return send("DELETE", "/query/" + encodeURIComponent(id));
		},

		/**
		 * Asociaciones proyecto-consulta { id, projectId, queryId, config, status, createdAt }. filters (opcionales y
		 * combinables): { projectId, queryId, status }.
		 */
		listProjectQueries: function(filters) {
			var params = [];
			for (var name in filters || {}) {
				if (filters[name] !== null && filters[name] !== undefined && filters[name] !== "") {
					params.push(encodeURIComponent(name) + "=" + encodeURIComponent(filters[name]));
				}
			}
			return send("GET", "/project-query" + (params.length ? "?" + params.join("&") : ""));
		},

		/**
		 * Proyectos con sus consultas asociadas: [ { id, name, description, status, createdAt, queries: [ { id, name,
		 * cesql, config, status, createdAt, projectQueryId, projectQueryConfig, projectQueryStatus } ] } ]. Las
		 * consultas sin proyecto no aparecen.
		 */
		listProjectQueryCompose: function() {
			return send("GET", "/project-query-compose");
		},

		/** association: { projectId, queryId, config?, status? }. 409 si la pareja ya existe. */
		createProjectQuery: function(association) {
			return send("POST", "/project-query", association);
		},

		updateProjectQuery: function(id, association) {
			return send("PUT", "/project-query/" + encodeURIComponent(id), association);
		},

		deleteProjectQuery: function(id) {
			return send("DELETE", "/project-query/" + encodeURIComponent(id));
		}
	};

	function send(method, path, body) {
		var deferred = new Deferred();
		if (!client.baseUrl) {
			deferred.reject({
				code: "NOT_CONFIGURED",
				message: "El servicio de consultas y proyectos no está configurado. Pida al administrador que configure su URL en el plug-in."
			});
			return deferred.promise;
		}
		var url = client.baseUrl.replace(/\/+$/, "") + path;
		var headers = {
			"Accept": "application/json",
			// dojo/request lo agrega por defecto y obligaría al servicio a permitirlo también en CORS.
			"X-Requested-With": null
		};
		if (body) {
			headers["Content-Type"] = "application/json";
		}
		xhr(url, {
			method: method,
			data: body ? JSON.stringify(body) : null,
			handleAs: "text",
			headers: headers
		}).response.then(function(response) {
			// dojo/request trata el estado 0 como éxito (por file://), pero aquí significa que el navegador no obtuvo
			// respuesta.
			if (!response.status) {
				fail(response);
				return;
			}
			var text = response.text;
			deferred.resolve(text && text.trim() ? JSON.parse(text) : null);
		}, function(error) {
			fail(error.response);
		});
		return deferred.promise;

		function fail(response) {
			var status = response && response.status;
			if (!status) {
				// Sin estado: el servicio no responde o el navegador bloqueó la solicitud (CSP de ICN si la URL no es
				// https, certificado no aceptado o CORS).
				deferred.reject({
					status: 0,
					code: "SERVICE_UNAVAILABLE",
					message: "No se pudo comunicar con el servicio de consultas y proyectos (" + url + "). Verifique que esté en " +
						"ejecución, que use https, que el navegador acepte su certificado y que permita solicitudes " +
						"(CORS) desde ICN."
				});
				return;
			}
			// ErrorResponse del servicio: { status, error, message, details[] }; details trae los errores de validación.
			var data = null;
			try {
				data = JSON.parse(response.text);
			} catch (e) {
				// Cuerpo que no es JSON: se usa el mensaje genérico.
			}
			var message = data && typeof data.message === "string" ? data.message :
				"El servicio de consultas y proyectos respondió con un error (HTTP " + status + ").";
			if (data && data.details instanceof Array && data.details.length) {
				message += " " + data.details.join(" ");
			}
			deferred.reject({
				status: status,
				code: data && typeof data.error === "string" ? data.error : "HTTP_" + status,
				message: message
			});
		}
	}

	return client;
});
