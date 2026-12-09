# syntax=docker/dockerfile:1
FROM node:24-alpine AS web
WORKDIR /web
COPY web/admin-console/package*.json ./
RUN npm ci
COPY web/admin-console/ ./
# vite writes to ../../src/Engine.Api/wwwroot, so mirror that layout
RUN mkdir -p /src/Engine.Api && sed -i "s#'../../src/Engine.Api/wwwroot'#'/out'#" vite.config.ts && npm run build

FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src
COPY . .
RUN dotnet publish src/Engine.Api/Engine.Api.csproj -c Release -o /app/api --no-self-contained \
 && dotnet publish src/Engine.Worker/Engine.Worker.csproj -c Release -o /app/worker --no-self-contained

FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS api
WORKDIR /app
COPY --from=build /app/api .
COPY --from=web /out ./wwwroot
# tenant folders: writable by the app user (a volume is usually mounted here)
RUN mkdir -p /app/data && chown $APP_UID /app/data
ENV Engine__DataRoot=/app/data
ENV ASPNETCORE_URLS=http://+:8080
EXPOSE 8080
USER $APP_UID
ENTRYPOINT ["dotnet", "Engine.Api.dll"]

FROM mcr.microsoft.com/dotnet/runtime:10.0 AS worker
WORKDIR /app
COPY --from=build /app/worker .
RUN mkdir -p /app/data && chown $APP_UID /app/data
ENV Engine__DataRoot=/app/data
USER $APP_UID
ENTRYPOINT ["dotnet", "Engine.Worker.dll"]
